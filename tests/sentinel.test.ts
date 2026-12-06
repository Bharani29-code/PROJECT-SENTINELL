import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

// Configure isolated in-memory test environment BEFORE dynamically importing app/db
process.env.NODE_ENV = 'test';
process.env.SENTINEL_DB_PATH = ':memory:';

let baseUrl = '';
let server: { close: (cb: () => void) => void };
let closeDb: () => Promise<void>;

let accessToken = '';
let refreshCookie = '';
let demoIncidentId = '';
let pendingActionId = '';

function extractRefreshCookie(res: Response): string {
  const setCookies = res.headers.getSetCookie?.() || [];
  for (const c of setCookies) {
    if (c.startsWith('sentinel_refresh=')) {
      return c.split(';')[0];
    }
  }
  const fallback = res.headers.get('set-cookie');
  if (fallback && fallback.includes('sentinel_refresh=')) {
    return fallback.split(';')[0];
  }
  return '';
}

describe('PROJECT SENTINEL End-to-End API & Self-Healing Tests', () => {
  before(async () => {
    const [{ createApp }, { db }, { runMigrations }, { seedDatabase }] = await Promise.all([
      import('../src/app'),
      import('../src/database/client'),
      import('../src/database/migrate'),
      import('../src/database/seed')
    ]);
    closeDb = () => db.close();

    await runMigrations();
    await seedDatabase();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
  });

  it('GET /api/health returns healthy status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; database: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'sqlite');
  });

  it('rejects unauthenticated requests to protected monitoring routes', async () => {
    const res = await fetch(`${baseUrl}/api/monitoring/overview`);
    assert.equal(res.status, 401);
  });

  it('registers a new operator, rotates refresh tokens, and detects token reuse', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Operator',
        email: 'test.operator@sentinel.cloud',
        password: 'Password123',
        rememberMe: true
      })
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as { accessToken: string; user: { email: string } };
    assert.equal(regBody.user.email, 'test.operator@sentinel.cloud');
    assert.ok(regBody.accessToken);

    const firstCookie = extractRefreshCookie(regRes);
    assert.ok(firstCookie.startsWith('sentinel_refresh='));

    // Rotate refresh token
    const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: firstCookie }
    });
    assert.equal(refreshRes.status, 200);
    const refreshBody = (await refreshRes.json()) as { accessToken: string };
    assert.ok(refreshBody.accessToken);
    accessToken = refreshBody.accessToken;
    refreshCookie = extractRefreshCookie(refreshRes);
    assert.notEqual(refreshCookie, firstCookie);

    // Reuse detection: presenting old revoked cookie must fail with 401
    const reuseRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: firstCookie }
    });
    assert.equal(reuseRes.status, 401);

    // Sign back in as seeded operator for clean subsequent tests
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'operator@sentinel.cloud',
        password: 'Sentinel@2026',
        rememberMe: true
      })
    });
    assert.equal(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as { accessToken: string };
    accessToken = loginBody.accessToken;
    refreshCookie = extractRefreshCookie(loginRes);
  });

  it('supports forgot password and reset password flow', async () => {
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test.operator@sentinel.cloud' })
    });
    assert.equal(forgotRes.status, 200);
    const forgotBody = (await forgotRes.json()) as { demoResetToken?: string };
    assert.ok(forgotBody.demoResetToken);

    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: forgotBody.demoResetToken,
        newPassword: 'NewPassword123'
      })
    });
    assert.equal(resetRes.status, 200);
  });

  it('fetches dashboard overview KPIs, services, and runs health probe', async () => {
    const ovRes = await fetch(`${baseUrl}/api/monitoring/overview`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    assert.equal(ovRes.status, 200);
    const ov = (await ovRes.json()) as {
      kpis: { totalMonitoredServices: number };
      services: Array<{ id: string }>;
    };
    assert.equal(ov.kpis.totalMonitoredServices, 8);
    assert.ok(ov.services.length === 8);

    const probeRes = await fetch(`${baseUrl}/api/services/${ov.services[0].id}/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    assert.equal(probeRes.status, 200);
  });

  it('executes full 10-stage Self-Healing workflow with human approval and recovery verification', async () => {
    // 1. Trigger Demo Failure (Stages 1-2)
    const demoRes = await fetch(`${baseUrl}/api/recovery/demo-failure`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify({ serviceSlugOrId: 'payment-engine', failureMode: 'connection_pool' })
    });
    assert.equal(demoRes.status, 201);
    const demoBody = (await demoRes.json()) as {
      incident: { id: string; status: string; workflowStep: number };
      service: { status: string };
    };
    demoIncidentId = demoBody.incident.id;
    assert.equal(demoBody.incident.workflowStep, 2);
    assert.equal(demoBody.service.status, 'Critical');

    // 2. Run Self-Healing Diagnosis & Plan (Stages 3-6)
    const healRes = await fetch(`${baseUrl}/api/recovery/incidents/${demoIncidentId}/run-self-healing`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    assert.equal(healRes.status, 200);
    const healBody = (await healRes.json()) as {
      incident: { status: string; workflowStep: number };
      rca: { rootCause: string } | null;
      recoveryActions: Array<{ id: string; executionStatus: string }>;
    };
    assert.equal(healBody.incident.status, 'Awaiting Approval');
    assert.equal(healBody.incident.workflowStep, 6);
    assert.ok(healBody.rca?.rootCause);
    assert.ok(healBody.recoveryActions.length > 0);
    pendingActionId = healBody.recoveryActions[0].id;

    // 3. Human Approval & Controlled Execution + Verification (Stages 7-10)
    const approveRes = await fetch(`${baseUrl}/api/recovery/actions/${pendingActionId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify({ decision: 'Approved', note: 'Verified safe restart.' })
    });
    assert.equal(approveRes.status, 200);
    const approveBody = (await approveRes.json()) as {
      incident: { status: string; workflowStep: number };
      service: { status: string };
      verifications: Array<{ verificationResult: string; healthStatus: string }>;
    };
    assert.equal(approveBody.incident.status, 'Recovered');
    assert.equal(approveBody.incident.workflowStep, 10);
    assert.equal(approveBody.service.status, 'Healthy');
    assert.equal(approveBody.verifications[0].verificationResult, 'Recovered');
  });

  it('answers grounded AI Operations queries and exports incident CSV', async () => {
    const aiRes = await fetch(`${baseUrl}/api/ai/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify({ question: 'Was the last recovery successful?' })
    });
    assert.equal(aiRes.status, 200);
    const aiBody = (await aiRes.json()) as { answer: string };
    assert.ok(aiBody.answer.includes('Recovered'));

    const csvRes = await fetch(`${baseUrl}/api/incidents/export/csv`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Incident ID'));
    assert.ok(csvText.includes('Recovered'));
  });

  it('logs out securely and clears refresh session', async () => {
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: refreshCookie }
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutRefresh = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: refreshCookie }
    });
    assert.equal(postLogoutRefresh.status, 401);
  });
});
