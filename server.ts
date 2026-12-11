import express from "express";
import path from "node:path";

const app = express();
const port = Number(process.env.PORT) || 3000;

const distPath = path.resolve("dist");

app.use(express.static(distPath));

app.get("/{*path}", (_req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
});

app.listen(port, "0.0.0.0", () => {
    console.log(`CRM server running on port ${port}`);
});