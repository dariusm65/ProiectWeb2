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
      },
      AssessedBuilding: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          externalKey: { type: 'string' },
          normalizedAddress: { type: 'string' },
          sector: { type: 'string' },
          riskCategory: {
            type: 'string',
            enum: ['RsI', 'RsII', 'RsIII', 'RsIV', 'urgency', 'consolidated', 'uncategorized']
          },
          seismicRiskClass: { type: 'string', nullable: true, enum: ['RsI', 'RsII', 'RsIII', 'RsIV', null] },
          consolidationStatus: { type: 'string', enum: ['consolidated', 'in_progress', 'not_consolidated'] },
          lat: { type: 'number', nullable: true },
          lng: { type: 'number', nullable: true },
          geocodeConfidence: { type: 'number', nullable: true },
          geocodeStatus: { type: 'string', enum: ['pending', 'auto_matched', 'confirmed', 'rejected'] },
          manualOverride: { type: 'boolean' },
          duplicateGroupKey: { type: 'string', nullable: true },
          duplicateStatus: { type: 'string', enum: ['none', 'candidate', 'confirmed_distinct'] },
          reviewNotes: { type: 'string', nullable: true }
        }
      },
      BuildingPhoto: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          url: { type: 'string' },
          caption: { type: 'string', nullable: true },
          mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] },
          fileSizeBytes: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      SeismicEvent: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          eventId: { type: 'string' },
          occurredAt: { type: 'string', format: 'date-time' },
          magnitude: { type: 'number' },
          depthKm: { type: 'number' },
          lat: { type: 'number' },
          lng: { type: 'number' },
          region: { type: 'string', nullable: true },
          distanceToBucharestKm: { type: 'number' },
          estimatedIntensityBucharest: { type: 'number', nullable: true },
          feltInBucharest: { type: 'boolean' },
          parentEventId: { type: 'string', format: 'uuid', nullable: true }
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
    },
    '/api/buildings': {
      get: {
        summary: 'List or search Bucharest AMCCRS assessed buildings (C-008)',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'riskCategory', in: 'query', schema: { type: 'string' } },
          { name: 'riskClass', in: 'query', schema: { type: 'string' } },
          { name: 'sector', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 6 } },
          { name: 'consolidationStatus', in: 'query', schema: { type: 'string' } },
          { name: 'mapOnly', in: 'query', schema: { type: 'boolean' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 3000, default: 50 },
            description: 'Max 500 for full building records; up to 3000 when mapOnly=true'
          }
        ],
        responses: { '200': { description: 'Paginated assessed buildings' }, '400': { description: 'Invalid query' } }
      }
    },
    '/api/buildings/stats': {
      get: {
        summary:
          'Get live PostgreSQL building aggregations by risk category, sector breakdown, geocoding/review coverage, and consolidation year availability (C-008)',
        responses: {
          '200': {
            description:
              'Aggregated building statistics (totals, byRiskCategory, bySector, sectorBreakdown, byConsolidationStatus, geocoding, consolidationByYear)'
          }
        }
      }
    },
    '/api/buildings/{id}': {
      get: {
        summary: 'Get assessed building details, photos, and duplicate-group siblings (C-008)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Assessed building details' },
          '400': { description: 'Invalid UUID' },
          '404': { description: 'Assessed building not found' }
        }
      }
    },
    '/api/buildings/review-queue': {
      get: {
        summary: 'List buildings requiring curator geocoding or duplicate-candidate review (C-010)',
        security: [{ cookieAuth: [] }],
        parameters: [
          { name: 'filter', in: 'query', schema: { type: 'string', enum: ['all', 'geocode', 'duplicate'], default: 'all' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 25 } }
        ],
        responses: {
          '200': { description: 'Paginated review queue and summary counts' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Requires curator or admin role' }
        }
      }
    },
    '/api/buildings/{id}/geocode': {
      patch: {
        summary: 'Confirm or reject building coordinates and resolve duplicate status (C-010)',
        security: [{ cookieAuth: [], csrfHeader: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Updated building with manual_override = true' },
          '400': { description: 'Invalid payload or coordinates outside Bucharest bounds' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Missing CSRF token or insufficient role' },
          '404': { description: 'Assessed building not found' }
        }
      }
    },
    '/api/buildings/{id}/photos': {
      post: {
        summary: 'Upload a building photo (JPEG/PNG/WebP magic-byte validated, max 5 MB) (C-010)',
        security: [{ cookieAuth: [], csrfHeader: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '201': { description: 'Uploaded photo metadata' },
          '400': { description: 'Invalid image magic bytes or missing file' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Missing CSRF token or insufficient role' },
          '404': { description: 'Assessed building not found' },
          '413': { description: 'File exceeds 5 MB limit' }
        }
      }
    },
    '/api/buildings/{id}/photos/{photoId}': {
      delete: {
        summary: 'Delete an uploaded building photo from PostgreSQL and disk (C-010)',
        security: [{ cookieAuth: [], csrfHeader: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'photoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        responses: {
          '200': { description: 'Photo deleted' },
          '400': { description: 'Invalid UUID' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Missing CSRF token or insufficient role' },
          '404': { description: 'Building photo not found' }
        }
      }
    },
    '/api/stats/summary': {
      get: {
        summary:
          'Alias of /api/buildings/stats: summary statistics by risk category, sector breakdown, consolidation, and geocoding coverage (C-008)',
        responses: { '200': { description: 'Summary statistics' } }
      }
    },
    '/api/earthquakes': {
      get: {
        summary: 'List INFP seismic events ordered by occurredAt descending (C-008)',
        parameters: [
          { name: 'minMagnitude', in: 'query', schema: { type: 'number' } },
          { name: 'feltOnly', in: 'query', schema: { type: 'boolean' } },
          { name: 'rootOnly', in: 'query', schema: { type: 'boolean' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } }
        ],
        responses: { '200': { description: 'Paginated seismic events' }, '400': { description: 'Invalid query' } }
      }
    },
    '/api/earthquakes/status': {
      get: {
        summary: 'Get persistent INFP poller telemetry and daily continuity status (C-008)',
        responses: {
          '200': {
            description:
              'Latest poll timestamp/status, active days count, total success/error polls, and last 30 UTC days'
          }
        }
      }
    },
    '/api/earthquakes/{id}': {
      get: {
        summary: 'Get seismic event details, parent sequence, and grouped aftershocks (C-008)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Seismic event details' }, '404': { description: 'Seismic event not found' } }
      }
    },
    '/api/earthquakes/{id}/felt': {
      get: {
        summary: 'Get aggregated "Am simțit" citizen felt intensity reports for a seismic event',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Felt intensity reports' }, '404': { description: 'Seismic event not found' } }
      },
      post: {
        summary: 'Submit or update an "Am simțit" felt intensity report (1–10) for a seismic event',
        security: [{ csrfHeader: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Existing report updated' },
          '201': { description: 'Report created' },
          '400': { description: 'Invalid payload' },
          '403': { description: 'Missing or invalid CSRF token' },
          '404': { description: 'Seismic event not found' }
        }
      }
    },
    '/api/subscriptions/me': {
      get: {
        summary: 'Get current authenticated user alert subscription preferences',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Subscription preferences' }, '401': { description: 'Unauthenticated' } }
      },
      put: {
        summary: 'Create or update alert subscription preferences and promote visitor to subscriber',
        security: [{ cookieAuth: [], csrfHeader: [] }],
        responses: {
          '200': { description: 'Updated subscription preferences' },
          '400': { description: 'Invalid payload' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Missing or invalid CSRF token' }
        }
      },
      delete: {
        summary: 'Deactivate current authenticated user alert subscription',
        security: [{ cookieAuth: [], csrfHeader: [] }],
        responses: {
          '200': { description: 'Subscription deactivated' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Missing or invalid CSRF token' }
        }
      }
    },
    '/api/subscriptions/unsubscribe': {
      get: {
        summary: 'Deactivate an alert subscription via one-click email unsubscribe token',
        parameters: [{ name: 'token', in: 'query', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Unsubscribed' }, '400': { description: 'Missing token' }, '404': { description: 'Invalid token' } }
      }
    }
  }
} as const;
