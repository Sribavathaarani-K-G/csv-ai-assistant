import express from "express";
import multer from "multer";
import cors from "cors";
import dotenv from "dotenv";
import process from "node:process";
import { parseCsv } from "./utils/parseCsv.js";
import { startProducer, publishCsvRows } from "./kafka/producer.js";
import { driver } from "./neo4j/driver.js";
import { llmUnderstandQuestion } from "./utils/llmChatbot.js";

dotenv.config();

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
app.use(cors());
app.use(express.json());

await startProducer();

// Upload CSV file
app.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });

  const { headers, rows } = parseCsv(req.file.buffer.toString("utf-8"));
  if (!headers.length) return res.status(400).json({ message: "CSV has no headers" });

  const session = driver.session();
  try {
    await session.run(`MATCH (n:CsvRow) DETACH DELETE n`);
    await session.run(`MATCH (m:CsvMeta) DETACH DELETE m`);

    await session.run(
      `CREATE (m:CsvMeta { headers: $headers, filename: $filename, createdAt: datetime() })`,
      { headers, filename: req.file.originalname }
    );

    await publishCsvRows(headers, rows);

    res.json({
      message: `Published ${rows.length} rows to Kafka. Consumers write Neo4j in batches of ${process.env.BATCH_SIZE || 10}.`,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Upload failed", error: error.message });
  } finally {
    await session.close();
  }
});

// Display CSV data
app.get("/display", async (req, res) => {
  const session = driver.session();
  try {
    const metaResult = await session.run(
      `MATCH (m:CsvMeta) RETURN m.headers AS headers LIMIT 1`
    );
    const headers = metaResult.records[0]?.get("headers") || [];
    if (!headers.length) return res.json({ headers: [], rows: [] });

    const result = await session.run(
      `MATCH (r:CsvRow) RETURN properties(r) AS props ORDER BY r.rowIndex`
    );

    const rows = result.records.map((rec) => {
      const props = rec.get("props");
      return headers.map((h) => (props[h] == null ? "" : String(props[h])));
    });

    res.json({ headers, rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Neo4j read failed", error: error.message });
  } finally {
    await session.close();
  }
});

// LLM Chat endpoint (main chat)
app.post("/chat", async (req, res) => {
  const { question } = req.body;

  if (!question?.trim()) {
    return res.status(400).json({ answer: "Please enter a question." });
  }

  const session = driver.session();

  try {
    const metaResult = await session.run(`
      MATCH (m:CsvMeta)
      RETURN m.headers AS headers
      ORDER BY m.createdAt DESC
      LIMIT 1
    `);

    const headers = metaResult.records[0]?.get("headers") || [];

    if (!headers.length) {
      return res.json({
        answer: "No CSV data is available. Please upload a CSV file first.",
      });
    }

    const result = await llmUnderstandQuestion(question, headers, session);

    res.json({
      answer: result.answer,
      cypherQuery: result.cypherQuery,
      recordCount: result.recordCount,
    });
  } catch (error) {
    console.error("Chat error:", error);
    res.status(500).json({
      answer: "Unable to process the question. Please try again.",
    });
  } finally {
    await session.close();
  }
});

// Get schema info
app.get("/schema", async (req, res) => {
  const session = driver.session();

  try {
    const metaResult = await session.run(`
      MATCH (m:CsvMeta)
      RETURN m.headers AS headers, m.filename AS filename
      ORDER BY m.createdAt DESC
      LIMIT 1
    `);

    const headers = metaResult.records[0]?.get("headers") || [];
    const filename = metaResult.records[0]?.get("filename") || "";

    const countResult = await session.run(`
      MATCH (r:CsvRow)
      RETURN count(r) AS totalRows
    `);

    const totalRows = countResult.records[0]?.get("totalRows")?.toNumber?.() || 0;

    res.json({
      filename,
      headers,
      totalRows,
    });
  } catch (error) {
    console.error("Schema error:", error);
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

app.listen(5000, () => {
  console.log("API on http://localhost:5000");
});