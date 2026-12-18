import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const python=path.join(root,'.venv','Scripts','python.exe')
export default defineConfig({
  testDir:'./e2e',workers:1,fullyParallel:false,timeout:45000,
  use:{baseURL:'http://127.0.0.1:8000',channel:process.env.PW_BROWSER_CHANNEL||'msedge',headless:true,trace:'retain-on-failure',screenshot:'only-on-failure'},
  webServer:{command:`"${python}" -m uvicorn backend.tests.e2e_server:app --host 127.0.0.1 --port 8000`,cwd:root,url:'http://127.0.0.1:8000/api/health',reuseExistingServer:false,timeout:45000},
})
