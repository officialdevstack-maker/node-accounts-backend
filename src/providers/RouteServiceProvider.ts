import { ServiceProvider } from '../lib/core/boot/index.js';
import { config } from '../lib/core/config/index.js';

export class RouteServiceProvider extends ServiceProvider {
  async routes(): Promise<void> {
    this.app.express.get('/', (_req, res) => {
      res.redirect(config('app.frontendUrl'));
    });

    const { apiV1Route } = await import('../routes/api.js');
    this.app.express.use('/api', apiV1Route);
  }
}
