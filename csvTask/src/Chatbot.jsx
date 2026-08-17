import { useState, useRef, useEffect } from "react";

const BACKEND_URL = "http://localhost:5000";

function Chatbot({ isVisible }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [schema, setSchema] = useState(null);
  const messagesEndRef = useRef(null);

  // Fetch schema on mount
  useEffect(() => {
    fetch(`${BACKEND_URL}/schema`)
      .then((res) => res.json())
      .then((data) => setSchema(data))
      .catch(console.error);
  }, []);

  
  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendQuestion = async () => {
    if (!question.trim() || loading) return;

    const currentQuestion = question;
    setMessages((prev) => [...prev, { type: "user", text: currentQuestion }]);
    setQuestion("");
    setLoading(true);

    try {
      const res = await fetch(`${BACKEND_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: currentQuestion }),
      });

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          type: "bot",
          text: data.answer,
          cypherQuery: data.cypherQuery,
          recordCount: data.recordCount,
        },
      ]);
    } catch (error) {
      console.error(error);
      setMessages((prev) => [
        ...prev,
        { type: "bot", text: "Something went wrong. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!isVisible) return null;

  return (
    <>
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          style={{
            position: "fixed",
            bottom: "20px",
            right: "20px",
            width: "60px",
            height: "60px",
            borderRadius: "50%",
            backgroundColor: "#2563eb",
            color: "white",
            border: "none",
            cursor: "pointer",
            fontSize: "24px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            zIndex: 1000,
          }}
        >
          💬
        </button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <div
          style={{
            position: "fixed",
            bottom: "20px",
            right: "20px",
            width: "400px",
            height: "550px",
            backgroundColor: "white",
            borderRadius: "12px",
            boxShadow: "0 4px 20px rgba(0,0,0,0.25)",
            display: "flex",
            flexDirection: "column",
            zIndex: 1000,
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              backgroundColor: "#2563eb",
              color: "white",
              padding: "12px 15px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span style={{ fontWeight: "bold", fontSize: "16px" }}>
              CSV AI Assistant
            </span>
            <button
              onClick={() => setIsOpen(false)}
              style={{
                background: "none",
                border: "none",
                color: "white",
                fontSize: "20px",
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>

          {/* Schema Info */}
          {schema && schema.headers?.length > 0 && (
            <div
              style={{
                padding: "8px 12px",
                backgroundColor: "#f1f5f9",
                fontSize: "11px",
                color: "#64748b",
                borderBottom: "1px solid #e2e8f0",
              }}
            >
              <strong>{schema.filename || "CSV Data"}</strong> | {schema.headers.length} columns | {schema.totalRows} rows
            </div>
          )}

          {/* Messages */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "15px",
              backgroundColor: "#f8fafc",
            }}
          >
            {messages.length === 0 && (
              <div style={{ color: "#64748b", textAlign: "center", marginTop: "20px" }}>
                <p>Ask me!</p>
                {/* {schema?.headers?.length > 0 && (
                  <div style={{ marginTop: "15px", textAlign: "left", fontSize: "12px" }}>
                    <p style={{ marginBottom: "8px" }}><strong>Available columns:</strong></p>
                    <p style={{ color: "#475569", lineHeight: "1.6" }}>
                      {schema.headers.join(", ")}
                    </p>
                  </div>
                )} */}
              </div>
            )}

            {messages.map((message, index) => (
              <div
                key={index}
                style={{
                  display: "flex",
                  justifyContent: message.type === "user" ? "flex-end" : "flex-start",
                  marginBottom: "10px",
                }}
              >
                <div
                  style={{
                    maxWidth: "85%",
                    padding: "10px 14px",
                    borderRadius: message.type === "user"
                      ? "18px 18px 4px 18px"
                      : "18px 18px 18px 4px",
                    backgroundColor: message.type === "user" ? "#2563eb" : "white",
                    color: message.type === "user" ? "white" : "#1e293b",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    fontSize: "14px",
                    lineHeight: "1.5",
                  }}
                >
                  {message.text}
                </div>
              </div>
            ))}

            {/* Loading indicator */}
            {loading && (
              <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: "10px" }}>
                <div
                  style={{
                    padding: "12px 16px",
                    backgroundColor: "white",
                    borderRadius: "18px 18px 18px 4px",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                  }}
                >
                  <div style={{ display: "flex", gap: "4px" }}>
                    <span style={{ width: "8px", height: "8px", backgroundColor: "#94a3b8", borderRadius: "50%", animation: "pulse 1s infinite" }}></span>
                    <span style={{ width: "8px", height: "8px", backgroundColor: "#94a3b8", borderRadius: "50%", animation: "pulse 1s infinite 0.2s" }}></span>
                    <span style={{ width: "8px", height: "8px", backgroundColor: "#94a3b8", borderRadius: "50%", animation: "pulse 1s infinite 0.4s" }}></span>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div
            style={{
              padding: "10px",
              borderTop: "1px solid #e2e8f0",
              display: "flex",
              gap: "8px",
              backgroundColor: "white",
            }}
          >
            <input
              type="text"
              value={question}
              placeholder="Ask about your data..."
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !loading) sendQuestion();
              }}
              disabled={loading}
              style={{
                flex: 1,
                padding: "10px 14px",
                border: "1px solid #cbd5e1",
                borderRadius: "20px",
                outline: "none",
                fontSize: "14px",
              }}
            />
            <button
              onClick={sendQuestion}
              disabled={loading || !question.trim()}
              style={{
                padding: "10px 18px",
                backgroundColor: loading || !question.trim() ? "#94a3b8" : "#2563eb",
                color: "white",
                border: "none",
                borderRadius: "20px",
                cursor: loading || !question.trim() ? "not-allowed" : "pointer",
                fontSize: "14px",
                fontWeight: "500",
              }}
            >
              Send
            </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.4; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </>
  );
}

export default Chatbot;