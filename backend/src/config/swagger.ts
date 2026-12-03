export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'SYNAPSE Distributed File Management System API',
    version: '1.0.0',
    description:
      'REST API for SYNAPSE — AI-Powered, Self-Healing Distributed File Management System with Intelligent Storage Optimization and Fault Tolerance.',
  },
  servers: [{ url: 'http://localhost:5000', description: 'Local Development API' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { summary: 'Liveness probe', responses: { '200': { description: 'OK' } } } },
    '/ready': { get: { summary: 'Readiness probe (PostgreSQL & Redis)', responses: { '200': { description: 'Ready' } } } },
    '/metrics': { get: { summary: 'Prometheus metrics exposition', responses: { '200': { description: 'Prometheus text format' } } } },
    '/api/auth/register': { post: { summary: 'Register user account', responses: { '201': { description: 'Created' } } } },
    '/api/auth/login': { post: { summary: 'Authenticate and issue JWT + HttpOnly refresh cookie', responses: { '200': { description: 'OK' } } } },
    '/api/auth/refresh': { post: { summary: 'Rotate refresh token and issue new access token', responses: { '200': { description: 'OK' } } } },
    '/api/auth/logout': { post: { summary: 'Revoke session and clear refresh cookie', responses: { '200': { description: 'OK' } } } },
    '/api/auth/2fa/setup': { post: { summary: 'Generate TOTP secret for 2FA', responses: { '200': { description: 'OK' } } } },
    '/api/auth/2fa/verify': { post: { summary: 'Confirm TOTP code and enable 2FA', responses: { '200': { description: 'OK' } } } },
    '/api/files': { get: { summary: 'List authorized files', responses: { '200': { description: 'OK' } } } },
    '/api/files/upload': { post: { summary: 'Upload and distribute file into encrypted chunks', responses: { '201': { description: 'Uploaded' } } } },
    '/api/files/{id}/download': { get: { summary: 'Reconstruct and stream file from healthy replicas', responses: { '200': { description: 'Stream' } } } },
    '/api/nodes': { get: { summary: 'List registered distributed storage nodes', responses: { '200': { description: 'OK' } } } },
    '/api/network/hash-ring': { get: { summary: 'Inspect SHA-256 consistent hashing ring', responses: { '200': { description: 'OK' } } } },
    '/api/recovery/trigger': { post: { summary: 'Trigger automatic replica recovery (Admin)', responses: { '200': { description: 'Triggered' } } } },
    '/api/ai/chat': { post: { summary: 'RAG grounded chat across authorized documents', responses: { '200': { description: 'OK' } } } },
    '/api/backups': { get: { summary: 'List backup snapshots', responses: { '200': { description: 'OK' } } }, post: { summary: 'Create full or incremental backup', responses: { '201': { description: 'Created' } } } },
  },
}
