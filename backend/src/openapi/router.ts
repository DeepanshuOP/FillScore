import { Router } from 'express';
import { buildOpenApi } from './spec';

// GET /api/openapi.json: the OpenAPI 3.1 description of this API, public (it describes routes, not data). Built once.
export const openapiRouter = Router();
const doc = buildOpenApi();
openapiRouter.get('/openapi.json', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').json(doc);
});
