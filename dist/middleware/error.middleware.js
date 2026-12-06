"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorMiddleware = errorMiddleware;
const zod_1 = require("zod");
const errors_1 = require("../utilities/errors");
function errorMiddleware(err, _req, res, _next) {
    if (err instanceof errors_1.AppError) {
        res.status(err.statusCode).json({
            error: {
                code: err.code,
                message: err.message,
                details: err.details
            }
        });
        return;
    }
    if (err instanceof zod_1.ZodError) {
        res.status(400).json({
            error: {
                code: 'VALIDATION_ERROR',
                message: err.errors[0]?.message || 'Validation failed.',
                details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message }))
            }
        });
        return;
    }
    console.error('[sentinel-error]', err);
    res.status(500).json({
        error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'An unexpected server error occurred.'
        }
    });
}
//# sourceMappingURL=error.middleware.js.map