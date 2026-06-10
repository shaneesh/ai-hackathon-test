import { useRef, useState } from "react";
import { DIALECTS } from "../utils/constants";

export default function SchemaPanel({
  schemaData, stats, isIndexing, indexError,
  fileName, dialect, setDialect, onFile,
}) {
  const fileInputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [openSheets, setOpenSheets] = useState({});
  const [openTables, setOpenTables] = useState({});

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
  };

  const toggleSheet = (name) =>
    setOpenSheets((p) => ({ ...p, [name]: !p[name] }));

  const toggleTable = (key) =>
    setOpenTables((p) => ({ ...p, [key]: !p[key] }));

  const hasSchema = stats.tables > 0;

  return (
    <aside className="panel-left">
      <header className="panel-header">
        <span className="header-dot" />
        <span className="header-title">DB Spec RAG</span>
        {isIndexing && <span className="badge-indexing">indexing…</span>}
      </header>

      {/* Upload zone */}
      <div
        className={`upload-zone${dragOver ? " drag" : ""}`}
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <span className="upload-icon">⬆</span>
        {fileName ? (
          <>
            <p className="upload-label">{fileName}</p>
            <p className="upload-sub">click to replace</p>
          </>
        ) : (
          <>
            <p className="upload-label">Drop Excel DB spec here</p>
            <p className="upload-sub">.xlsx · .xls · multi-sheet</p>
          </>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        style={{ display: "none" }}
        onChange={(e) => onFile(e.target.files[0])}
      />

      {indexError && (
        <div className="error-bar">⚠ {indexError}</div>
      )}

      {/* Schema tree */}
      <div className="schema-tree">
        {!hasSchema && !isIndexing && (
          <p className="empty-hint">No schema loaded.<br />Upload a spec to begin.</p>
        )}

        {Object.entries(schemaData).map(([sheet, tables]) => (
          <div key={sheet} className="sheet-group">
            <button
              className={`sheet-header${openSheets[sheet] ? " open" : ""}`}
              onClick={() => toggleSheet(sheet)}
            >
              <span className="chevron">▶</span>
              <span className="sheet-name">{sheet}</span>
              <span className="badge-count">{tables.length}</span>
            </button>

            {openSheets[sheet] && tables.map(({ tableName, columns }) => {
              const key = `${sheet}::${tableName}`;
              return (
                <div key={tableName} className="table-item">
                  <button
                    className="table-name"
                    onClick={() => toggleTable(key)}
                  >
                    <span className="t-chevron">{openTables[key] ? "▾" : "▸"}</span>
                    {tableName}
                    <span className="col-count">{columns.length}c</span>
                  </button>

                  {openTables[key] && (
                    <ul className="col-list">
                      {columns.map((col) => (
                        <li key={col.name} className="col-row">
                          <span className="col-name">{col.name}</span>
                          {col.pk && <span className="tag tag-pk">PK</span>}
                          {col.fk && <span className="tag tag-fk">FK</span>}
                          <span className="col-type">{col.type}</span>
                          {col.nullable && <span className="col-null">?</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Dialect selector */}
      <div className="dialect-bar">
        <label className="dialect-label" htmlFor="dialect">Dialect</label>
        <select
          id="dialect"
          className="dialect-select"
          value={dialect}
          onChange={(e) => setDialect(e.target.value)}
        >
          {DIALECTS.map((d) => (
            <option key={d.value} value={d.value}>{d.label}</option>
          ))}
        </select>
      </div>

      {/* Stats footer */}
      <div className="stats-bar">
        <span>Sheets <b>{stats.sheets}</b></span>
        <span>Tables <b>{stats.tables}</b></span>
        <span>Cols <b>{stats.columns}</b></span>
      </div>
    </aside>
  );
}
