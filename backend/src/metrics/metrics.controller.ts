import { Controller, Get, NotFoundException, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { mayReadMetrics } from '../common/security/docs-and-metrics';

/**
 * Prometheus-compatible /metrics endpoint.
 * Uses prom-client if available, falls back to basic JSON.
 * On a server it asks for `Authorization: Bearer <METRICS_TOKEN>`: the API is reachable from outside.
 */
@ApiTags('Metrics')
@Controller('metrics')
export class MetricsController {

  @Public()
  @Get()
  @ApiOperation({ summary: 'Prometheus metrics endpoint' })
  async getMetrics(@Req() req: Request, @Res() res: Response) {
    if (!mayReadMetrics(req.headers.authorization)) throw new NotFoundException();
    try {
      const client = require('prom-client') as typeof import('prom-client');
      client.collectDefaultMetrics({ prefix: 'icomply_' });
      const metrics = await client.register.metrics();
      res.set('Content-Type', client.register.contentType);
      res.send(metrics);
    } catch {
      // prom-client not installed — return basic JSON metrics
      const basic = {
        uptime_seconds:     process.uptime(),
        memory_heap_used:   process.memoryUsage().heapUsed,
        memory_heap_total:  process.memoryUsage().heapTotal,
        memory_rss:         process.memoryUsage().rss,
        node_version:       process.version,
        timestamp:          new Date().toISOString(),
      };
      res.json(basic);
    }
  }
}
