import dotenv from "dotenv";
import process from "node:process";
import { kafka, TOPIC, GROUP_ID, BATCH_SIZE } from "../config/kafka.js";
import { saveRowsToNeo4j } from "../neo4j/writeRows.js";

dotenv.config();

const consumerId = process.env.CONSUMER_ID || "1";

async function startConsumer() {
  const consumer = kafka.consumer({ groupId: GROUP_ID });
  await consumer.connect();
  await consumer.subscribe({ topic: TOPIC, fromBeginning: true });
  console.log(`Consumer-${consumerId} started (group=${GROUP_ID}, batch=${BATCH_SIZE})`);
  await consumer.run({
    eachBatchAutoResolve: false, 
    eachBatch: async ({ batch, resolveOffset, heartbeat, commitOffsetsIfNecessary }) => {
      const all = batch.messages;

      for (let i = 0; i < all.length; i += BATCH_SIZE) {
        const chunk = all.slice(i, i + BATCH_SIZE);
        const rows = chunk.map((m) => JSON.parse(m.value.toString()));   // takes raw binary data m.value, converts into normal string, and parse back into readable JS object

        console.log(
          `Consumer-${consumerId} processing ${rows.length} rows | partition=${batch.partition}`
        );

        await saveRowsToNeo4j(rows);

        for (const msg of chunk) {
          resolveOffset(msg.offset);
        }
        await heartbeat();
        await commitOffsetsIfNecessary();
      }
    },
  });
}

startConsumer().catch((err) => {
  console.error(`Consumer-${consumerId} failed:`, err);
  process.exit(1);
});