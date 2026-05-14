/**
 * @param {string} apiKey
 * @param {string} promptText
 * @param {string} systemPrompt
 * @param {object} responseSchema
 * @returns {Promise<any>}
 */
export async function generateAIResponseSafe(apiKey, promptText, systemPrompt, responseSchema) {
	const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey || ''}`;
	const payload = {
		contents: [{ parts: [{ text: promptText }] }],
		systemInstruction: { parts: [{ text: systemPrompt }] },
		generationConfig: {
			responseMimeType: 'application/json',
			responseSchema
		}
	};

	let retries = 3;
	let delay = 1000;
	let lastError = 'Failed to connect to AI.';

	for (let i = 0; i < retries; i += 1) {
		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!response.ok) {
				const errText = await response.text();
				throw new Error(`API Error ${response.status}: ${errText.substring(0, 80)}...`);
			}
			const data = await response.json();
			const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;
			if (!textResponse) throw new Error('Empty response from AI.');
			return JSON.parse(textResponse);
		} catch (error) {
			lastError = error instanceof Error ? error.message : 'Unknown AI error';
			if (i === retries - 1) return { error: lastError };
			await new Promise((resolve) => setTimeout(resolve, delay));
			delay *= 2;
		}
	}

	return { error: lastError };
}
