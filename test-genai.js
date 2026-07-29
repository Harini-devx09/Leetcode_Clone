const { GoogleGenAI } = require('@google/genai');

try {
  console.log(typeof GoogleGenAI);
  const ai = new GoogleGenAI({ apiKey: 'test' });
  console.log('success');
} catch (e) {
  console.error(e);
}
