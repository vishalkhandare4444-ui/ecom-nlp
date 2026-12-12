#!/usr/bin/env node
const url = process.env.REINDEX_URL || "http://localhost:4000/search/reindex";
fetch(url, { method: "POST" })
  .then((r) => r.json())
  .then((d) => console.log("Indexed:", d.indexed ?? d))
  .catch((e) => {
    console.error("Reindex failed:", e.message);
    process.exit(1);
  });
