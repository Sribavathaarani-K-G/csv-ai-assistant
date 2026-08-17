import { useState } from "react";

const BACKEND_URL = "http://localhost:5000";

function CsvFile({ onDataLoaded }) {  // Add prop here
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    try {
      setStatus("Uploading...");
      const res = await fetch(`${BACKEND_URL}/upload`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || data.error || "Upload failed");
      }

      alert(data.message);
      setStatus(data.message);
      setHeaders([]);
      setRows([]);
    } catch (error) {
      console.error(error);
      alert("Upload failed.");
      setStatus("Upload failed");
    }
  };

  const handleDisplay = async () => {
    try {
      setStatus("Loading from Neo4j nodes...");
      const res = await fetch(`${BACKEND_URL}/display`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || "Display failed");
      }

      if (!data.headers?.length || !data.rows?.length) {
        alert("Upload a CSV file first");
        setStatus("No data in Neo4j");
        return;
      }

      setHeaders(data.headers);
      setRows(data.rows);
      setStatus("Loaded from Neo4j row nodes");
      
      // Notify parent that data is loaded
      if (onDataLoaded) {
        onDataLoaded();
      }
    } catch (error) {
      console.error(error);
      alert("Could not read data. Is the backend running?");
      setStatus("Display failed");
    }
  };

  return (
    <>
      <input type="file" accept=".csv" onChange={handleUpload} />
      <button type="button" onClick={handleDisplay}>
        Display
      </button>
      {status && <p>{status}</p>}

      {rows.length > 0 && (
        <table border="1">
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default CsvFile;