import { useState, useCallback } from "react";
import * as XLSX from "xlsx";
import { useVectorStore } from "./hooks/useVectorStore";
import { useChat } from "./hooks/useChat";
import SchemaPanel from "./components/SchemaPanel";
import ChatPanel from "./components/ChatPanel";
import "./styles.css";

export default function App() {
  const [dialect, setDialect] = useState("mysql");
  const [fileName, setFileName] = useState(null);

  const {
    schemaData,
    schemaText,
    stats,
    isIndexing,
    indexError,
    ingestExcel,
    similaritySearch,
  } = useVectorStore();

  const { messages, isThinking, sendMessage, clearChat } = useChat({
    schemaText,
    similaritySearch,
    dialect,
  });

  const handleFile = useCallback(
    (file) => {
      if (!file) return;
      setFileName(file.name);
      const reader = new FileReader();
      reader.onload = (e) => {
        const wb = XLSX.read(e.target.result, { type: "array" });
        ingestExcel(wb);
      };
      reader.readAsArrayBuffer(file);
    },
    [ingestExcel]
  );

  return (
    <div className="app">
      <SchemaPanel
        schemaData={schemaData}
        stats={stats}
        isIndexing={isIndexing}
        indexError={indexError}
        fileName={fileName}
        dialect={dialect}
        setDialect={setDialect}
        onFile={handleFile}
      />
      <ChatPanel
        messages={messages}
        isThinking={isThinking}
        hasSchema={stats.tables > 0}
        dialect={dialect}
        onSend={(text) => sendMessage(text)}
        onClear={clearChat}
        schemaData={schemaData}
      />
    </div>
  );
}
