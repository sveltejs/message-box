// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, render } from '../src/index.js';

Error.stackTraceLimit = Infinity;

/**
 * @param {string} str
 */
function deindent(str) {
	const indentation = /^[ \t]+/m.exec(str)?.[0] ?? '';
	const regex = new RegExp(`^${indentation}`, 'gm');

	return str.replace(regex, '').trim();
}

test('parses a simple message', () => {
	const markdown = deindent(`
		## foo

		> This is the foo message

		Here are some details about foo
	`);

	const messages = parse(markdown);

	assert.deepEqual(messages, [
		{
			code: 'foo',
			variants: [
				{
					text: 'This is the foo message',
					variables: []
				}
			],
			details: 'Here are some details about foo'
		}
	]);
});

test('only splits messages at headings of the same level', () => {
	const markdown = deindent(`
		## foo

		> First message

		#### Fine print

		> Quoted details

		## bar

		> Second message
	`);

	const messages = parse(markdown);

	assert.deepEqual(
		messages.map((message) => message.code),
		['foo', 'bar']
	);
	assert.equal(messages[0].details, '#### Fine print\n\n> Quoted details');
});

test('parses a message with variables', () => {
	const markdown = deindent(`
		## foo

		> This message includes \`%stuff%\`
	`);

	const messages = parse(markdown);

	assert.deepEqual(messages[0].variants[0].variables, ['stuff']);
});

test('ignores literal percentages when parsing variables', () => {
	const markdown = deindent(`
		## invalid_offset

		> Expected a keyframe offset between 0% and 100%, received %value%
	`);

	const [message] = parse(markdown);

	assert.deepEqual(message.variants[0].variables, ['value']);
});

test('parses a message with multiple variants', () => {
	const markdown = deindent(`
		## foo

		> This variant has no variables

		> This variant has \`%stuff%\`
	`);

	const messages = parse(markdown);

	assert.deepEqual(messages[0].variants, [
		{
			text: 'This variant has no variables',
			variables: []
		},
		{
			text: 'This variant has `%stuff%`',
			variables: ['stuff']
		}
	]);
});

test('renders a function', () => {
	const markdown = deindent(`
		## foo

		> Hello stranger

		> Hello %name%

		> %message% %name%
	`);

	const [message] = parse(markdown);

	const template = deindent(`
		/**
		 * @param {VALUES} values
		 */
		function CODE(values) {
			return {
				message: MESSAGE(values)
			};
		}
	`);

	const code = render(message, template);
	const fn = new Function(`${code}\n\nreturn foo`)();

	assert.ok(
		code.includes(
			'@param {void | { "name": string; "message"?: string }} values'
		),
		code
	);

	assert.deepEqual(fn(), {
		message: 'Hello stranger'
	});

	assert.deepEqual(fn({ name: 'world' }), {
		message: 'Hello world'
	});

	assert.deepEqual(fn({ name: 'world', message: 'Greetings' }), {
		message: 'Greetings world'
	});
});

test('correctly replaces with $$', () => {
	const markdown = deindent(`
		## foo$$

		> $$ behaves weirdly with replaceAll if you're not careful

		Always use the function form instead of passing a string containing $$ as the second argument
	`);

	const [message] = parse(markdown);

	const template = deindent(`
		/**
		 * DESCRIPTION
		 * @param {VALUES} values
		 */
		function CODE(values) {
			return {
				message: MESSAGE(values)
			};
		}
	`);

	const code = render(message, template);

	const expected = deindent(`
		/**
		 * $$ behaves weirdly with replaceAll if you're not careful
		 * @param {void} values
		 */
		function foo$$(values) {
			return {
				message: \`$$ behaves weirdly with replaceAll if you're not careful\`
			};
		}
	`);

	assert.deepEqual(code, expected);
});
