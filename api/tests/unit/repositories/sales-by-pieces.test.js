'use strict';
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const saleRepository = require('../../../src/repositories/sale.repository');
let server, connection, Model;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(server.getUri()).asPromise();
  Model = connection.model('SalesByPieces', new mongoose.Schema({}, { strict: false }));
});
afterAll(async () => {
  await connection.close();
  await server.stop();
});

test('most items first ranks by quantity across pages and keeps the filter', async () => {
  await Model.create({
    name: 'two lines',
    shop: 'a',
    number_of_items: 2,
    items: [{ item_quantity: 1 }, { item_quantity: 1 }],
  });
  await Model.create({
    name: 'five of one',
    shop: 'a',
    number_of_items: 1,
    items: [{ item_quantity: 5 }],
  });
  await Model.create({ name: 'one', shop: 'a', number_of_items: 1, items: [{ item_quantity: 1 }] });
  await Model.create({
    name: 'other shop',
    shop: 'b',
    number_of_items: 1,
    items: [{ item_quantity: 9 }],
  });
  const page = (number) =>
    saleRepository.paginateByPieces(
      { shop: 'a' },
      { page: number, limit: 2 },
      { SaleModel: Model }
    );
  const first = await page(1);
  expect(first.results.map((doc) => doc.get('name'))).toEqual(['five of one', 'two lines']);
  expect(first).toMatchObject({ page: 1, totalPages: 2, totalResults: 3 });
  expect((await page(2)).results.map((doc) => doc.get('name'))).toEqual(['one']);
});
