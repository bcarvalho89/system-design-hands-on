import cluster from 'node:cluster';
import process from 'node:process';

const numWorkers = process.env.WORKERS ? Number(process.env.WORKERS) : 4;

if (cluster.isPrimary) {
  console.log(`Primary ${process.pid} is running`);

  for (let i = 0; i < numWorkers; i++) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code, signal) => {
    console.log(`worker ${worker.process.pid} died`);
  });
} else {
  await import('./server.ts');
}
