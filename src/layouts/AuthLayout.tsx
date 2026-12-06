import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { SentinelLogo } from '../components/SentinelLogo';
import { useTheme } from '../context/ThemeContext';

export function AuthLayout({
  title,
  subtitle,
  children
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-white dark:bg-[#080808] flex flex-col lg:flex-row">
      {/* Left Brand / Mission Panel */}
      <div className="hidden lg:flex lg:w-5/12 xl:w-1/2 flex-col justify-between border-r border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-[#141414] p-12">
        <SentinelLogo />

        <div className="max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#080808] px-3 py-1 text-xs font-medium text-neutral-700 dark:text-[#A3A3A3]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
            TRIVORA 2026 • Autonomous Cloud Operations
          </div>

          <h1 className="text-4xl font-semibold tracking-tight text-neutral-950 dark:text-white leading-tight">
            Don&apos;t Just Monitor Systems. Make Them Resilient.
          </h1>

          <p className="text-sm leading-relaxed text-neutral-600 dark:text-[#A3A3A3]">
            PROJECT SENTINEL continuously ingests cloud telemetry, detects statistical anomalies,
            diagnoses root causes with AI correlation, enforces human-approved remediation gates,
            and verifies SLA recovery end-to-end.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
            <div>
              <div className="text-xs font-mono uppercase text-neutral-500 dark:text-[#A3A3A3]">
                Detection
              </div>
              <div className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">
                Z-Score Engine
              </div>
            </div>
            <div>
              <div className="text-xs font-mono uppercase text-neutral-500 dark:text-[#A3A3A3]">
                Safety Gate
              </div>
              <div className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">
                Human-in-Loop
              </div>
            </div>
            <div>
              <div className="text-xs font-mono uppercase text-neutral-500 dark:text-[#A3A3A3]">
                Cloud Native
              </div>
              <div className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">
                GCP Ready
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-neutral-500 dark:text-[#A3A3A3]">
          Build Intelligent. Scale Limitless. • Enterprise Reliability Platform
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <SentinelLogo />
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={toggleTheme}
              className="sentinel-btn-secondary px-2.5 py-2"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md py-8">
          <div className="mb-8">
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">
              {title}
            </h2>
            <p className="mt-1.5 text-sm text-neutral-600 dark:text-[#A3A3A3]">{subtitle}</p>
          </div>
          {children}
        </div>

        <div className="text-center text-xs text-neutral-500 dark:text-[#A3A3A3]">
          Protected by refresh-token rotation &amp; audit logging
        </div>
      </div>
    </div>
  );
}
