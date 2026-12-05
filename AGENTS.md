# Repository guidance

- Use official OpenAI sources for prices and model aliases. Record the source alongside each alias.
- Keep pricing calculations independent of ChatGPT's page structure. Keep picker selectors together so a layout change can be fixed in one place.
- Read only the picker elements needed for model identification. Fetch prices without credentials and store the validated rates locally.
- Run `npm test` and `npm run build` before delivery. Verify picker changes in both Chrome and Firefox.
