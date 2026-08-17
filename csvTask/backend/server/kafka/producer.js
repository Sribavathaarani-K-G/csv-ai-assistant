import { kafka, TOPIC, BATCH_SIZE } from "../config/kafka.js";

const producer = kafka.producer();
let connected = false;

export async function startProducer() {
  if (!connected) {
    await producer.connect();
    connected = true;
    console.log("Kafka producer connected");
  }
}

export async function publishCsvRows(headers, rows) {
  await startProducer();

  const messages = rows.map((row, index) => ({
    key: String(index % 2), // 2 partitions → half each consumer
    value: JSON.stringify({ index, headers, row }),
  }));

  for (let i = 0; i < messages.length; i += BATCH_SIZE) {
    const chunk = messages.slice(i, i + BATCH_SIZE);
    await producer.send({ topic: TOPIC, messages: chunk });
    console.log(`Published batch of ${chunk.length} messages to ${TOPIC}`);
  }
}


// Use

// Load balancing 
// Network efficiency