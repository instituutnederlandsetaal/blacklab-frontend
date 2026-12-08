// BlackLab 5.1 parse-pattern responses from the edges corpus.

export const parseFixtures = {
	// Source query: [word="water"] =align=>en [word="water"]
	parallel: {
		params: { patt: '[word="water"] =align=>en [word="water"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "water"] =align=>en [word = "water"]',
			json: {
				bcqlFragment: '[word = "water"] =align=>en [word = "water"]',
				type: 'relmatch',
				parent: {
					bcqlFragment: '[word = "water"]',
					type: 'compare',
					clauses: [
						{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
						{ bcqlFragment: '"water"', type: 'string', value: 'water' },
					],
					operation: '=',
				},
				children: [
					{
						bcqlFragment: ' =align=>en [word = "water"]',
						type: 'reltarget',
						relType: 'align',
						clause: {
							bcqlFragment: '[word = "water"]',
							type: 'compare',
							clauses: [
								{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
								{ bcqlFragment: '"water"', type: 'string', value: 'water' },
							],
							operation: '=',
						},
						targetVersion: 'en',
						alignment: true,
					},
				],
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: ^--> [word="water"]
	root: {
		params: { patt: '^--> [word="water"]', pattlang: 'default' },
		parsed: {
			bcql: '^--> [word = "water"]',
			json: {
				bcqlFragment: '^--> [word = "water"]',
				type: 'relmatch',
				children: [
					{
						bcqlFragment: '^--> [word = "water"]',
						type: 'reltarget',
						relType: '.+',
						clause: {
							bcqlFragment: '[word = "water"]',
							type: 'compare',
							clauses: [
								{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
								{ bcqlFragment: '"water"', type: 'string', value: 'water' },
							],
							operation: '=',
						},
						spanMode: 'target',
						direction: 'root',
					},
				],
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: <s type="quoted"> [word="water"]
	sentence_attributes: {
		params: { patt: '<s type="quoted"> [word="water"]', pattlang: 'default' },
		parsed: {
			bcql: '<s type="quoted"> [word = "water"]',
			json: {
				bcqlFragment: '<s type="quoted"> [word = "water"]',
				type: 'sequence',
				clauses: [
					{ bcqlFragment: '<s type="quoted">', type: 'tags', name: 's', attributes: { type: { bcqlFragment: '"quoted"', type: 'string', value: 'quoted' } }, adjust: 'leading_edge' },
					{
						bcqlFragment: '[word = "water"]',
						type: 'compare',
						clauses: [
							{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
							{ bcqlFragment: '"water"', type: 'string', value: 'water' },
						],
						operation: '=',
					},
				],
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: <s> [word="water"]{1,2} [word="fire"]
	sentence_repeat: {
		params: { patt: '<s> [word="water"]{1,2} [word="fire"]', pattlang: 'default' },
		parsed: {
			bcql: '<s> [word = "water"]{1,2} [word = "fire"]',
			json: {
				bcqlFragment: '<s> [word = "water"]{1,2} [word = "fire"]',
				type: 'sequence',
				clauses: [
					{ bcqlFragment: '<s>', type: 'tags', name: 's', adjust: 'leading_edge' },
					{
						bcqlFragment: '[word = "water"]{1,2}',
						type: 'repeat',
						clause: {
							bcqlFragment: '[word = "water"]',
							type: 'compare',
							clauses: [
								{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
								{ bcqlFragment: '"water"', type: 'string', value: 'water' },
							],
							operation: '=',
						},
						min: 1,
						max: 2,
					},
					{
						bcqlFragment: '[word = "fire"]',
						type: 'compare',
						clauses: [
							{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
							{ bcqlFragment: '"fire"', type: 'string', value: 'fire' },
						],
						operation: '=',
					},
				],
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="(?-i)water.*"]{1,} [!(word="fire")]
	sensitive_negation: {
		params: { patt: '[word="(?-i)water.*"]{1,} [!(word="fire")]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "(?-i)water.*"]+ [word!="fire"]',
			json: {
				bcqlFragment: '[word = "(?-i)water.*"]+ [word!="fire"]',
				type: 'sequence',
				clauses: [
					{
						bcqlFragment: '[word = "(?-i)water.*"]+',
						type: 'repeat',
						clause: {
							bcqlFragment: '[word = "(?-i)water.*"]',
							type: 'compare',
							clauses: [
								{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
								{ bcqlFragment: '"water.*"', type: 'string', value: 'water.*' },
							],
							operation: '=',
							sensitivity: 's',
						},
						min: 1,
					},
					{
						bcqlFragment: '[word!="fire"]',
						type: 'not',
						clause: {
							bcqlFragment: '[word = "fire"]',
							type: 'compare',
							clauses: [
								{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
								{ bcqlFragment: '"fire"', type: 'string', value: 'fire' },
							],
							operation: '=',
						},
					},
				],
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word=".*"]
	simple: {
		params: { patt: '[word=".*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = ".*"]',
			json: {
				bcqlFragment: '[word = ".*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*"', type: 'string', value: '.*' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="(?-i)a.*|b.*"]
	alternative_0: {
		params: { patt: '[word="(?-i)a.*|b.*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "(?-i)a.*|b.*"]',
			json: {
				bcqlFragment: '[word = "(?-i)a.*|b.*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '"a.*|b.*"', type: 'string', value: 'a.*|b.*' },
				],
				operation: '=',
				sensitivity: 's',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="(?-i).*a|.*b"]
	alternative_1: {
		params: { patt: '[word="(?-i).*a|.*b"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "(?-i).*a|.*b"]',
			json: {
				bcqlFragment: '[word = "(?-i).*a|.*b"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*a|.*b"', type: 'string', value: '.*a|.*b' },
				],
				operation: '=',
				sensitivity: 's',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="(?-i)(a|b).*"]
	alternative_2: {
		params: { patt: '[word="(?-i)(a|b).*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "(?-i)(a|b).*"]',
			json: {
				bcqlFragment: '[word = "(?-i)(a|b).*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '"(a|b).*"', type: 'string', value: '(a|b).*' },
				],
				operation: '=',
				sensitivity: 's',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="(?-i).*a\|b|.*(c|d)"]
	alternative_3: {
		params: { patt: '[word="(?-i).*a\\|b|.*(c|d)"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "(?-i).*a\\|b|.*(c|d)"]',
			json: {
				bcqlFragment: '[word = "(?-i).*a\\|b|.*(c|d)"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*a\\|b|.*(c|d)"', type: 'string', value: '.*a\\|b|.*(c|d)' },
				],
				operation: '=',
				sensitivity: 's',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word=".*a|b"]
	mixed_0: {
		params: { patt: '[word=".*a|b"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = ".*a|b"]',
			json: {
				bcqlFragment: '[word = ".*a|b"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*a|b"', type: 'string', value: '.*a|b' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="a|b.*"]
	mixed_1: {
		params: { patt: '[word="a|b.*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "a|b.*"]',
			json: {
				bcqlFragment: '[word = "a|b.*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '"a|b.*"', type: 'string', value: 'a|b.*' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="a\.*"]
	mixed_2: {
		params: { patt: '[word="a\\.*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "a\\.*"]',
			json: {
				bcqlFragment: '[word = "a\\.*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '"a\\.*"', type: 'string', value: 'a\\.*' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word=".*"]
	mixed_3: {
		params: { patt: '[word=".*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = ".*"]',
			json: {
				bcqlFragment: '[word = ".*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*"', type: 'string', value: '.*' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word=".*a|.*"]
	mixed_4: {
		params: { patt: '[word=".*a|.*"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = ".*a|.*"]',
			json: {
				bcqlFragment: '[word = ".*a|.*"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*a|.*"', type: 'string', value: '.*a|.*' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word="a|"]
	mixed_5: {
		params: { patt: '[word="a|"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = "a|"]',
			json: {
				bcqlFragment: '[word = "a|"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '"a|"', type: 'string', value: 'a|' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
	// Source query: [word=".*a|"]
	mixed_6: {
		params: { patt: '[word=".*a|"]', pattlang: 'default' },
		parsed: {
			bcql: '[word = ".*a|"]',
			json: {
				bcqlFragment: '[word = ".*a|"]',
				type: 'compare',
				clauses: [
					{ bcqlFragment: 'word', type: 'symbol', value: 'word' },
					{ bcqlFragment: '".*a|"', type: 'string', value: '.*a|' },
				],
				operation: '=',
			},
		},
		searchField: 'contents__nl_1939',
	},
} as const;
