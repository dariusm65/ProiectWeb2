export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'P39 Bucharest Seismic Risk & Real-Time Seismic Events API',
    version: '0.1.0',
    description:
      'REST API for Bucharest AMCCRS assessed buildings, real-time INFP seismic events, aftershock email alerts, and live-DB RBAC authentication (C-001).'
  },
  servers: [
    {
      url: '/',
      description: 'Current origin'
    }
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'p39_session'
      },
      csrfHeader: {
        type: 'apiKey',
        in: 'header',
        name: 'X-CSRF-Token'
      }
    },
    schemas: {
      User: {
        type: 'object',
        required: ['id', 'email', 'role'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          role: {
            type: 'string',
            enum: ['visitor', 'subscriber', 'curator', 'admin']
          }
        }
      },
      AuthCredentials: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8, maxLength: 128 }
        }
      }
    }
  },
  paths: {
    '/api/health': {
      get: {
        summary: 'Check API and PostgreSQL 16 connectivity',
        responses: {
          '200': { description: 'PostgreSQL reachable' },
          '503': { description: 'PostgreSQL unreachable' }
        }
      }
    },
    '/api/auth/csrf': {
      get: {
        summary: 'Issue CSRF cookie and X-CSRF-Token value for mutating requests',
        responses: {
          '200': { description: 'CSRF token issued' }
        }
      }
    },
    '/api/auth/register': {
      post: {
        summary: 'Create a new visitor account and start a cookie session',
        security: [{ csrfHeader: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthCredentials' }
            }
          }
        },
        responses: {
          '201': { description: 'Account created' },
          '400': { description: 'Validation error' },
          '403': { description: 'Missing or invalid CSRF token' },
          '409': { description: 'Email already registered' },
          '429': { description: 'Rate limit exceeded' }
        }
      }
    },
    '/api/auth/login': {
      post: {
        summary: 'Authenticate user and rotate session cookie',
        security: [{ csrfHeader: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthCredentials' }
            }
          }
        },
        responses: {
          '200': { description: 'Authenticated' },
          '401': { description: 'Invalid credentials' },
          '403': { description: 'Missing or invalid CSRF token' },
          '429': { description: 'Rate limit exceeded' }
        }
      }
    },
    '/api/auth/logout': {
      post: {
        summary: 'Invalidate current session in PostgreSQL and clear cookie',
        security: [{ cookieAuth: [], csrfHeader: [] }],
        responses: {
          '200': { description: 'Session terminated' },
          '401': { description: 'Not authenticated' },
          '403': { description: 'Missing or invalid CSRF token' }
        }
      }
    },
    '/api/auth/me': {
      get: {
        summary: 'Return current authenticated user and live PostgreSQL role',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'Current user' },
          '401': { description: 'Not authenticated' }
        }
      }
    },
    '/api/rbac/visitor': {
      get: {
        summary: 'RBAC check requiring visitor, subscriber, curator, or admin role',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Authorized' }, '401': { description: 'Unauthenticated' } }
      }
    },
    '/api/rbac/subscriber': {
      get: {
        summary: 'RBAC check requiring subscriber, curator, or admin role',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'Authorized' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Forbidden' }
        }
      }
    },
    '/api/rbac/curator': {
      get: {
        summary: 'RBAC check requiring curator or admin role',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'Authorized' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Forbidden' }
        }
      }
    },
    '/api/rbac/admin': {
      get: {
        summary: 'RBAC check requiring admin role',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'Authorized' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Forbidden' }
        }
      }
    }
  }
} as const;
