# ChatGPT Model Prices

Compare API prices directly in the model picker on the ChatGPT website. **API 1×** marks the cheapest visible, selectable model with a published positive rate. Hover over a row or focus it with the keyboard to see the pricing model, rates in USD, benchmark cost, baseline, and date checked.

## Install from GitHub

### Firefox 128 or newer

1. Save the [signed Firefox XPI](https://github.com/eetosj/extension/releases/latest/download/chatgpt-model-prices-firefox.xpi) to your computer.
2. Open `about:addons`, click the gear icon, and choose **Install Add-on From File…**.
3. Select the XPI and click **Add**. Firefox keeps the extension installed after restarts.

### Chrome 124 or newer

1. Download the [Chrome ZIP](https://github.com/eetosj/extension/releases/latest/download/chatgpt-model-prices-chrome.zip) and extract it to a folder you can keep.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Select **Load unpacked** and choose the extracted folder containing `manifest.json`.

After installing, refresh your ChatGPT tab and open the model picker. The models you see depend on your signed-in account. [ChatGPT model guide](https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt)

To update Firefox, install the new signed XPI using the same steps. For Chrome, extract the new ZIP into the existing extension folder, then click **Reload** on the extension card. [Latest release](https://github.com/eetosj/extension/releases/latest)

## What the badges mean

The benchmark uses 1,000 uncached text input tokens and 1,000 output tokens at Standard API rates. When the document distinguishes context lengths, the extension uses short-context prices.

```text
benchmark in USD = (input USD per million + output USD per million) / 1,000
multiplier = model benchmark / cheapest selectable positive benchmark in this list
```

Each open menu or submenu has its own baseline. A single comparable model shows **API 1×**. Equally priced models share a multiplier. **Varies** means the option can automatically route to different models. **Price unavailable** means the extension lacks a verified model mapping or price. A higher thinking effort can use more tokens even when its model's unit price stays the same. ChatGPT manages subscription charges separately. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) · [Billing guide](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)

## Data and refresh

Opening the picker starts a credential-free background request to OpenAI's public Markdown document. The extension keeps validated model rates and their verification time in browser-local storage and refreshes after 24 hours of elapsed time while the picker is in use. A failed refresh keeps the previous rates and marks their date as cached in the details. A first-use failure displays **Price unavailable**. The extension retries after five minutes while in use. [Live pricing document](https://developers.openai.com/api/docs/pricing.md)

Model matching and comparison run locally. The extension reads the model controls, requests storage and access to the pricing host, and works without an API key. Model aliases and their official sources are in `src/models.js`. In the slider-based picker, select the model name above the slider to open the full list. In Work, **Default** (Finnish **Oletus**) can use different models depending on the reasoning selection. [ChatGPT picker guide](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex)

## Build and verify

Use Node.js 22.17 or newer and npm.

```sh
npm ci
npm test
npm run build
npm run test:browsers
```

The build produces the unpacked directories `dist/chrome` and `dist/firefox`, the Chrome ZIP, and an unsigned Firefox XPI named for its contents. For local development, load `dist/chrome` in Chrome. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. Firefox removes temporary add-ons when it restarts.

Unit tests cover the parser, model aliases, multiplier calculation, refresh, and offline recovery. Browser checks load the builds in disposable Chrome and Firefox profiles, open a controlled picker, and fetch real prices. Selenium Manager obtains browser drivers and Chrome for Testing when needed. Set `CHROME_BINARY` to a Chrome for Testing executable to select a specific installation.

For a live check, open two models in the same list, hover or focus each, and confirm the same baseline and price date appear. Open a submenu, close and reopen the picker, and switch chats. Check that each row has one badge and that arrow keys, Enter, and Escape still operate the picker.

## Publish a release

1. Build and verify the version you want to release.
2. Submit the generated Firefox XPI for *unlisted* signing and download the signed copy. [Mozilla signing guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/#self-distribution)
3. Create a GitHub Release tagged with the version, such as `v1.0.2`. Attach `dist/chatgpt-model-prices-chrome.zip` and upload the signed XPI as `chatgpt-model-prices-firefox.xpi`. Publish it as the latest release so the install links point to the new downloads.
