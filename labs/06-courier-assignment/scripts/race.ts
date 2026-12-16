const API_URL = 'http://127.0.0.1:3000';
const COURIERS = 10;

async function post(path: string, body?: object) {
  return fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: body && { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
}

const created = await post('/orders');
const order = (await created.json()) as { id: number };

const attempts = Array.from({ length: COURIERS }, async (_, index) => {
  const courierId = index + 1;
  const response = await post(`/orders/${order.id}/accept`, { courierId });
  return { courierId, status: response.status };
});

console.log(`order ${order.id}, ${COURIERS} couriers at once`);
console.table(await Promise.all(attempts));
