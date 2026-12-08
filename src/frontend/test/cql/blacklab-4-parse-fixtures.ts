// BlackLab 4.1.1 parse-pattern responses from the Gysseling corpus.

export const parseFixturesV4 = {
	// Source query: ^--> [word="water"]
	root: {
		params: { patt: '^--> [word="water"]', pattlang: 'default' },
		parsed: {
			bcql: '^--> [word="water"]',
			json: {
				bcqlFragment: '^--> [word="water"]',
				type: 'relmatch',
				children: [
					{
						bcqlFragment: '^--> [word="water"]',
						type: 'reltarget',
						relType: '.+',
						clause: { bcqlFragment: '[word="water"]', type: 'regex', value: 'water', annotation: 'word' },
						spanMode: 'target',
						direction: 'root',
					},
				],
			},
		},
	},
	// Source query: <s type="quoted"> [word="water"]
	sentence_attributes: {
		params: { patt: '<s type="quoted"> [word="water"]', pattlang: 'default' },
		parsed: {
			bcql: '<s type="quoted"> [word="water"]',
			json: {
				bcqlFragment: '<s type="quoted"> [word="water"]',
				type: 'sequence',
				clauses: [
					{ bcqlFragment: '<s type="quoted">', type: 'tags', name: 's', attributes: { type: 'quoted' }, adjust: 'leading_edge' },
					{ bcqlFragment: '[word="water"]', type: 'regex', value: 'water', annotation: 'word' },
				],
			},
		},
	},
	// Source query: <s> [word="water"]{1,2} [word="fire"]
	sentence_repeat: {
		params: { patt: '<s> [word="water"]{1,2} [word="fire"]', pattlang: 'default' },
		parsed: {
			bcql: '<s> ([word="water"]{1,2}) [word="fire"]',
			json: {
				bcqlFragment: '<s> ([word="water"]{1,2}) [word="fire"]',
				type: 'sequence',
				clauses: [
					{ bcqlFragment: '<s>', type: 'tags', name: 's', adjust: 'leading_edge' },
					{ bcqlFragment: '[word="water"]{1,2}', type: 'repeat', clause: { bcqlFragment: '[word="water"]', type: 'regex', value: 'water', annotation: 'word' }, min: 1, max: 2 },
					{ bcqlFragment: '[word="fire"]', type: 'regex', value: 'fire', annotation: 'word' },
				],
			},
		},
	},
	// Source query: [word="(?-i)water.*"]{1,} [!(word="fire")]
	sensitive_negation: {
		params: { patt: '[word="(?-i)water.*"]{1,} [!(word="fire")]', pattlang: 'default' },
		parsed: {
			bcql: '([word="(?-i)water.*"]+) [word!="fire"]',
			json: {
				bcqlFragment: '([word="(?-i)water.*"]+) [word!="fire"]',
				type: 'sequence',
				clauses: [
					{ bcqlFragment: '[word="(?-i)water.*"]+', type: 'repeat', clause: { bcqlFragment: '[word="(?-i)water.*"]', type: 'regex', value: '(?-i)water.*', annotation: 'word' }, min: 1 },
					{ bcqlFragment: '[word!="fire"]', type: 'not', clause: { bcqlFragment: '[word="fire"]', type: 'regex', value: 'fire', annotation: 'word' } },
				],
			},
		},
	},
	// Source query: [word=".*"]
	simple: { params: { patt: '[word=".*"]', pattlang: 'default' }, parsed: { bcql: '[word=".*"]', json: { bcqlFragment: '[word=".*"]', type: 'regex', value: '.*', annotation: 'word' } } },
	// Source query: [word="(?-i)a.*|b.*"]
	alternative_0: {
		params: { patt: '[word="(?-i)a.*|b.*"]', pattlang: 'default' },
		parsed: { bcql: '[word="(?-i)a.*|b.*"]', json: { bcqlFragment: '[word="(?-i)a.*|b.*"]', type: 'regex', value: '(?-i)a.*|b.*', annotation: 'word' } },
	},
	// Source query: [word="(?-i).*a|.*b"]
	alternative_1: {
		params: { patt: '[word="(?-i).*a|.*b"]', pattlang: 'default' },
		parsed: { bcql: '[word="(?-i).*a|.*b"]', json: { bcqlFragment: '[word="(?-i).*a|.*b"]', type: 'regex', value: '(?-i).*a|.*b', annotation: 'word' } },
	},
	// Source query: [word="(?-i)(a|b).*"]
	alternative_2: {
		params: { patt: '[word="(?-i)(a|b).*"]', pattlang: 'default' },
		parsed: { bcql: '[word="(?-i)(a|b).*"]', json: { bcqlFragment: '[word="(?-i)(a|b).*"]', type: 'regex', value: '(?-i)(a|b).*', annotation: 'word' } },
	},
	// Source query: [word="(?-i).*a\|b|.*(c|d)"]
	alternative_3: {
		params: { patt: '[word="(?-i).*a\\|b|.*(c|d)"]', pattlang: 'default' },
		parsed: { bcql: '[word="(?-i).*a\\|b|.*(c|d)"]', json: { bcqlFragment: '[word="(?-i).*a\\|b|.*(c|d)"]', type: 'regex', value: '(?-i).*a\\|b|.*(c|d)', annotation: 'word' } },
	},
	// Source query: [word=".*a|b"]
	mixed_0: { params: { patt: '[word=".*a|b"]', pattlang: 'default' }, parsed: { bcql: '[word=".*a|b"]', json: { bcqlFragment: '[word=".*a|b"]', type: 'regex', value: '.*a|b', annotation: 'word' } } },
	// Source query: [word="a|b.*"]
	mixed_1: { params: { patt: '[word="a|b.*"]', pattlang: 'default' }, parsed: { bcql: '[word="a|b.*"]', json: { bcqlFragment: '[word="a|b.*"]', type: 'regex', value: 'a|b.*', annotation: 'word' } } },
	// Source query: [word="a\.*"]
	mixed_2: { params: { patt: '[word="a\\.*"]', pattlang: 'default' }, parsed: { bcql: '[word="a\\.*"]', json: { bcqlFragment: '[word="a\\.*"]', type: 'regex', value: 'a\\.*', annotation: 'word' } } },
	// Source query: [word=".*"]
	mixed_3: { params: { patt: '[word=".*"]', pattlang: 'default' }, parsed: { bcql: '[word=".*"]', json: { bcqlFragment: '[word=".*"]', type: 'regex', value: '.*', annotation: 'word' } } },
	// Source query: [word=".*a|.*"]
	mixed_4: {
		params: { patt: '[word=".*a|.*"]', pattlang: 'default' },
		parsed: { bcql: '[word=".*a|.*"]', json: { bcqlFragment: '[word=".*a|.*"]', type: 'regex', value: '.*a|.*', annotation: 'word' } },
	},
	// Source query: [word="a|"]
	mixed_5: { params: { patt: '[word="a|"]', pattlang: 'default' }, parsed: { bcql: '[word="a|"]', json: { bcqlFragment: '[word="a|"]', type: 'regex', value: 'a|', annotation: 'word' } } },
	// Source query: [word=".*a|"]
	mixed_6: { params: { patt: '[word=".*a|"]', pattlang: 'default' }, parsed: { bcql: '[word=".*a|"]', json: { bcqlFragment: '[word=".*a|"]', type: 'regex', value: '.*a|', annotation: 'word' } } },
} as const;
