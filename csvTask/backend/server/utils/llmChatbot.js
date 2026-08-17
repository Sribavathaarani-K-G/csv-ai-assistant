import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { driver } from "../neo4j/driver.js";
import dotenv from "dotenv";
import process from "node:process";

dotenv.config();

const llm = new ChatGoogleGenerativeAI({
  model: "gemini-3.6-flash",
  temperature: 0,
  apiKey: process.env.GOOGLE_API_KEY,
});


// Detect data types for each column based on sample data
function detectColumnTypes(headers, sampleRows) {
  const columnTypes = {};

  for (const header of headers) {
    const values = sampleRows
      .map((row) => row[header])
      .filter((v) => v != null && String(v).trim() !== "");

    if (values.length === 0) {
      columnTypes[header] = "unknown";
      continue;
    }

    const numericCount = values.filter((v) => !isNaN(parseFloat(v))).length;
    const booleanValues = [
      "true", "false", "yes", "no", "active", "inactive",
      "enabled", "disabled", "1", "0", "on", "off"
    ];
    const booleanCount = values.filter((v) =>
      booleanValues.includes(String(v).toLowerCase())
    ).length;

    if (numericCount === values.length) {
      columnTypes[header] = "numeric";
    } else if (booleanCount === values.length) {
      columnTypes[header] = "boolean";
    } else {
      columnTypes[header] = "string";
    }
  }

  return columnTypes;
}


// Get schema context from Neo4j dynamically
 
async function getSchemaContext(session, headers) {
  const sampleResult = await session.run(`
    MATCH (r:CsvRow)
    RETURN properties(r) AS row
    LIMIT 5
  `);

  const sampleRows = sampleResult.records.map((rec) => {
    const row = rec.get("row");
    const { rowIndex: _rowIndex, ...data } = row;
    void _rowIndex;
    return data;
  });

  const columnTypes = detectColumnTypes(headers, sampleRows);

  return {
    headers,
    columnTypes,
    sampleData: sampleRows,
  };
}


// Build dynamic system prompt based on actual data schema

function buildSystemPrompt(schemaContext) {
  const { headers, columnTypes, sampleData } = schemaContext;

  if (!headers || headers.length === 0) {
    return "No data schema available.";
  }

  const schemaDescription = headers
    .map((h) => `  - ${h} (${columnTypes[h] || "unknown"})`)
    .join("\n");

  const columnHandling = Object.entries(columnTypes)
    .map(([col, type]) => {
      if (type === "numeric") {
        return `- ${col}: Numeric - use toFloat(r.\`${col}\`) for comparisons and aggregations`;
      } else if (type === "boolean") {
        return `- ${col}: Boolean/Status - compare with toLower(toString(r.\`${col}\`)) = 'value'`;
      } else {
        return `- ${col}: Text - use toLower(toString(r.\`${col}\`)) and CONTAINS for flexible matching`;
      }
    })
    .join("\n");

  return `You are a Cypher query expert for Neo4j. Convert natural language questions into valid Cypher queries.

DATABASE SCHEMA:
Node Label: CsvRow
Properties:
${schemaDescription}
  - rowIndex (numeric, internal use for ordering)

SAMPLE DATA:
${JSON.stringify(sampleData.slice(0, 3), null, 2)}

CYPHER QUERY RULES:
1. Always use node label "CsvRow" with alias "r"
2. Access properties using backticks for special characters: r.\`${headers[0]}\`
3. For numeric comparisons, use toFloat(r.\`property\`) or toInteger(r.\`property\`)
4. For string matching, use toLower(toString(r.\`property\`)) for case-insensitive search
5. Use CONTAINS for partial text matching
6. Use COUNT(r) for counting records
7. Use toFloat() with SUM(), AVG(), MAX(), MIN() for numeric aggregations
8. Always provide meaningful column aliases with AS
9. For listing results, ORDER BY r.rowIndex unless specific order requested
10. Limit results to 20 unless user asks for all or specific count
11. Never use RETURN * - always specify exact properties to return
12. For "show all" or "list all" queries, return all relevant columns
13. Handle NULL values with COALESCE() when needed

COLUMN TYPE HANDLING:
${columnHandling}

RESPONSE FORMAT:
Return ONLY the raw Cypher query. No explanations, no markdown code blocks, no additional text.`;
}


// Generate Cypher query using Gemini LLM

async function generateCypherQuery(question, schemaContext) {
  const systemPrompt = buildSystemPrompt(schemaContext);

  const response = await llm.invoke([
    { role: "system", content: systemPrompt },
    { role: "user", content: question },
  ]);

  let cypherQuery = response.content.trim();

  // Clean up markdown formatting if present
  cypherQuery = cypherQuery
    .replace(/```cypher\n?/gi, "")
    .replace(/```sql\n?/gi, "")
    .replace(/```\n?/g, "")
    .trim();

  return cypherQuery;
}


// Convert Neo4j Integer to JavaScript number

function convertNeo4jValue(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "object") {
    if (typeof value.toNumber === "function") {
      return value.toNumber();
    }
    if (value.low !== undefined && value.high !== undefined) {
      return value.low;
    }
  }
  return value;
}

/**
 * Format Neo4j results into natural language
 */
async function formatResponse(question, cypherQuery, queryResult) {
  const records = queryResult.records.map((record) => {
    const obj = {};
    record.keys.forEach((key) => {
      obj[key] = convertNeo4jValue(record.get(key));
    });
    return obj;
  });

  if (records.length === 0) {
    return "No results found matching your query.";
  }

  // For simple single-value results, return directly
  if (records.length === 1 && Object.keys(records[0]).length === 1) {
    const key = Object.keys(records[0])[0];
    const value = records[0][key];
    return `${key}: ${value}`;
  }

  // For small result sets, format directly without LLM
  if (records.length <= 5 && Object.keys(records[0]).length <= 3) {
    const formatted = records.map((r, i) => {
      const values = Object.entries(r)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      return `${i + 1}. ${values}`;
    }).join("\n");
    return `Found ${records.length} result(s):\n${formatted}`;
  }

  // Use LLM to format larger results
  const formatPrompt = `You are a helpful assistant. Format these database results into a clear, natural response.

User asked: "${question}"

Query results (${records.length} record${records.length > 1 ? "s" : ""}):
${JSON.stringify(records, null, 2)}

Instructions:
- Be concise and direct
- For counts/aggregations, state the number clearly
- For lists, format as a numbered list if 10 or fewer items
- For larger lists, summarize and show first few items
- Use natural language, avoid technical terms
- Include relevant data values from the results`;

  const response = await llm.invoke([
    { role: "system", content: formatPrompt },
    { role: "user", content: "Format these results as a helpful response." },
  ]);

  return response.content.trim();
}

/**
 * Main LLM chat function - Generic for any CSV
 */
export async function llmUnderstandQuestion(question, headers, existingSession = null) {
  const session = existingSession || driver.session();
  const shouldCloseSession = !existingSession;

  try {
    // Validate inputs
    if (!question || !question.trim()) {
      return {
        answer: "Please enter a question.",
      };
    }

    if (!headers || headers.length === 0) {
      return {
        answer: "No data available. Please upload a CSV file first.",
      };
    }

    // Get dynamic schema context
    const schemaContext = await getSchemaContext(session, headers);

    // Generate Cypher query
    const cypherQuery = await generateCypherQuery(question, schemaContext);
    console.log("Generated Cypher:", cypherQuery);

    // Validate basic query structure
    const upperQuery = cypherQuery.toUpperCase();
    if (!upperQuery.includes("MATCH") && !upperQuery.includes("RETURN")) {
      return {
        answer: "I couldn't understand that question. Please try rephrasing it.",
        cypherQuery: cypherQuery,
      };
    }

    // Execute the query
    const result = await session.run(cypherQuery);

    // Format response
    const formattedResponse = await formatResponse(question, cypherQuery, result);

    return {
      answer: formattedResponse,
      cypherQuery,
      recordCount: result.records.length,
    };
  } catch (error) {
    console.error("LLM Chatbot Error:", error.message);

    if (error.message.includes("Invalid input") || error.message.includes("SyntaxError")) {
      return {
        answer: "I had trouble understanding that question. Could you please rephrase it?",
      };
    }

    if (error.message.includes("API key") || error.message.includes("API_KEY")) {
      return {
        answer: "Gemini API configuration error. Please check your API key in .env file.",
      };
    }

    if (error.message.includes("quota") || error.message.includes("429")) {
      return {
        answer: "API rate limit reached. Please wait a moment and try again.",
      };
    }

    return {
      answer: "Something went wrong. Please try again or rephrase your question.",
    };
  } finally {
    if (shouldCloseSession) {
      await session.close();
    }
  }
}