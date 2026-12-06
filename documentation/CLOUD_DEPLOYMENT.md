# Google Cloud Platform Deployment Guide

PROJECT SENTINEL is designed for Google Cloud Run + Google Cloud SQL (PostgreSQL) + Google Gemini API.

## 1. Prerequisites
- Google Cloud SDK (`gcloud`) authenticated to your project.
- Enabled GCP APIs: `run.googleapis.com`, `sqladmin.googleapis.com`, `cloudbuild.googleapis.com`, `secretmanager.googleapis.com`.

## 2. Provision Cloud SQL (PostgreSQL 16)
```bash
gcloud sql instances create sentinel-pg \
  --database-version=POSTGRES_16 \
  --tier=db-f1-micro \
  --region=us-central1

gcloud sql databases create sentinel_db --instance=sentinel-pg
gcloud sql users create sentinel_user --instance=sentinel-pg --password=CHANGE_ME
```

Apply schema migration:
```bash
psql "$DATABASE_URL" -f backend/src/database/migrations/001_initial_schema.sql
```

## 3. Configure Secrets
Store secrets in Secret Manager (never commit `.env` files):
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `DATABASE_URL`
- `GEMINI_API_KEY` (optional; enables live Gemini model analysis)

## 4. Deploy to Cloud Run
```bash
gcloud builds submit --config cloudbuild.yaml
```

Or deploy directly from source:
```bash
gcloud run deploy project-sentinel \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --add-cloudsql-instances PROJECT_ID:us-central1:sentinel-pg \
  --set-env-vars NODE_ENV=production,COOKIE_SECURE=true
```
