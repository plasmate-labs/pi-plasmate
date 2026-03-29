---
name: plasmate
description: Browse the web using Plasmate SOM for token-efficient, structured page content. Use when reading documentation, checking references, or understanding web pages.
---

# Plasmate Web Browsing

Browse web pages using Plasmate's Semantic Object Model (SOM) instead of raw HTML. SOM uses 4x fewer tokens while preserving page structure, element roles, and interactive affordances.

## Tools

### browse_web

Fetch any URL and get structured SOM content.

```
Use the browse_web tool to read web pages.
The output includes semantic regions (navigation, main, footer),
typed elements (links, buttons, headings, tables),
and available actions (click, type, select).
```

Set `extract_text: true` for a compact text-only representation when you only need to read content.

### browse_web_compile

Compile a local HTML file to SOM without network requests.

```
Use browse_web_compile when you have HTML files in the project
and want structured content without fetching from the web.
```

## Configuration

Set `PLASMATE_CACHE_API_KEY` for faster cached lookups via the SOM Cache API.
Without it, the extension uses the local `plasmate` CLI (requires `npm install -g plasmate`).

## When to use

- Reading documentation or API references
- Checking Stack Overflow answers or GitHub READMEs
- Understanding what a website contains before making changes
- Extracting structured data from web pages
- Any task where you need web content in your context
