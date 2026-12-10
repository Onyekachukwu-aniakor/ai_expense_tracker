// Starts one in-memory MongoDB for the whole test run and shares its URI with the test files.
import { MongoMemoryServer } from 'mongodb-memory-server-core';

let mongo;

export async function setup(project) {
  mongo = await MongoMemoryServer.create();
  project.provide('mongoUri', mongo.getUri('expense-tracker-test'));
}

export async function teardown() {
  await mongo?.stop();
}
