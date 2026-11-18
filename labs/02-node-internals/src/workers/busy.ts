import {parentPort, workerData} from 'node:worker_threads';

const worker = () => {
    const {ms} = workerData;

    const finalTime = Date.now() + ms;

    while(Date.now() < finalTime) {
    }
    
    parentPort?.postMessage({ms});
}

worker();