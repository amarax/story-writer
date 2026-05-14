export const DEFAULT_STATE = {
	version: 3,
	title: 'Untitled Story',
	rootId: 'root-block',
	blocks: {
		'root-block': {
			id: 'root-block',
			outlineText: '',
			storyText: '',
			childrenIds: [],
			activeChildId: null
		}
	},
	conceptsText: '',
	concepts: {},
	conceptVersions: [],
	guides: { overall: '', chapter: '' },
	timelineOrder: [],
	apiKey: ''
};

export const GENERATING_DEFAULT = { ids: [], type: null };

export const CONCEPTS_SCHEMA = {
	type: 'ARRAY',
	description: 'A list of newly introduced concepts in the generated text.',
	items: {
		type: 'OBJECT',
		properties: {
			name: { type: 'STRING' },
			description: { type: 'STRING', description: 'Brief summary based on generated text.' },
			category: { type: 'STRING', description: 'Character, Location, Item, Lore, etc.' }
		}
	}
};
