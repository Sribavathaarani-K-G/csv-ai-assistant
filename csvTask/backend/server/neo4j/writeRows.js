import { driver, neo4j } from "./driver.js";

export async function saveRowsToNeo4j(rowsFromKafka) {
  if (!rowsFromKafka?.length) return;

  const session = driver.session();

  try {
    for (const item of rowsFromKafka) {
      const { index, row } = item;

      await session.run(
        `
        CREATE (r:CsvRow)
        SET r.rowIndex = $rowIndex
        SET r += $props
        `,
        {
          rowIndex: neo4j.int(index),
          props: row,
        }
      );
    }

    console.log(`Neo4j: saved ${rowsFromKafka.length} row node(s)`);
  } finally {
    await session.close();
  }
}