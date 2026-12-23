// The app follows the phone's language, and Node takes that from the computer: without this, tests that
// expect English fail on a German one. A test for German calls setLang('de') or stubs `navigator` itself.
Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
