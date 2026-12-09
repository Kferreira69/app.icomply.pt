import { SetMetadata } from '@nestjs/common';

export const REQUIRE_FEATURE_KEY = 'requireFeature';

/**
 * Marks a controller (or one route) as part of a feature the plan, a module or an add-on must include. Several keys
 * mean "any of them". Without keys the route is left out of a feature its controller is marked with.
 */
export const RequireFeature = (...features: string[]) => SetMetadata(REQUIRE_FEATURE_KEY, features);
