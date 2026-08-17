import { Kafka } from "kafkajs";
import dotenv from "dotenv";
import process from "node:process";

dotenv.config();

export const BATCH_SIZE = Number(process.env.BATCH_SIZE || 10);
export const TOPIC = process.env.KAFKA_TOPIC || "csv-rows";
export const GROUP_ID = process.env.KAFKA_GROUP_ID || "csv-processors";

export const kafka = new Kafka({
  clientId: "csv-app",    //ID name given to kafka server
  brokers: (process.env.KAFKA_BROKERS || "localhost:9092").split(","),  //
});