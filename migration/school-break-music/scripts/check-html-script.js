const fs = require("fs");

const html = fs.readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);

for (const [index, script] of scripts.entries()) {
  try {
    new Function(script);
  } catch (error) {
    console.error(`Script block ${index + 1} has a syntax error:`);
    throw error;
  }
}

console.log("HTML script syntax OK");
