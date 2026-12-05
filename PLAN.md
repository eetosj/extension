# ChatGPT model prices in Chrome and Firefox

The extension adds a price badge beside each model in the ChatGPT web picker. The cheapest comparable model in the open list is **API 1×**. Every multiplier compares the cost of 1,000 uncached input tokens and 1,000 output tokens at OpenAI's Standard API rates.

In the prices checked on December 5, 2026, the benchmark costs $0.012 for GPT-6 Sol and $0.060 for GPT-6 Pro, which uses GPT-6 Astra. A picker containing just these two models would show **API 1×** and **API 5×**. The API label distinguishes this benchmark from ChatGPT subscription billing. [OpenAI pricing](https://developers.openai.com/api/docs/pricing) · [ChatGPT model guide](https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt)

## Picker behavior

- Match models by exact name, ID, or a documented alias. Resolve labels such as “Pro” using the visible model family. Show “Varies” for automatic routing and “Price unavailable” for missing mappings or rates.
- Use the cheapest visible, selectable model with a positive benchmark as the baseline. Recalculate for changed lists and submenus. Tied prices receive the same badge.
- On hover or keyboard focus, show the pricing model, input and output rates, baseline, and date checked. Preserve normal picker interactions.

## Implementation and delivery

- Share JavaScript between Manifest V3 builds for Chrome and Firefox. Read picker elements on ChatGPT and fetch public pricing from the extension background process. [Cross-browser background scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)
- Fetch the official Markdown document on first use and refresh daily while in use. Parse Standard text tables by column name, using short-context rates where listed. Retain the last validated copy and its date on failure. Show “Price unavailable” if the first fetch fails. [Official pricing data](https://developers.openai.com/api/docs/pricing.md)
- Deliver an unpacked Chrome build, a Firefox package for temporary installation, and installation and verification instructions in `README.md`.

## Acceptance checks

- Verify the 1× and 5× example, ties, a single priced model, ambiguous labels, and a cheaper model appearing in an open picker.
- Test malformed pricing data, offline first use, and failed refresh with a valid cache.
- Load both browser builds and check the live picker for placement, light and dark themes, keyboard selection, and duplicate badges after reopening or navigating.

The user approved implementation on December 5, 2026.
