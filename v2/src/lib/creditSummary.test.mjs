import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	buildCreditSummaryIndex,
	lookupCreditSummary,
	stripHtmlTags,
} from './creditSummary.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('creditSummary', () => {
	it('strips HTML tags from credit names', () => {
		assert.equal(stripHtmlTags('<a href="/gigs/search.html?f=performer&q=The+Woj">The Woj</a>'), 'The Woj');
		assert.equal(
			stripHtmlTags('<span class="person">\n\t<a href="/people/martin.html">Martin Stebbing</a>\n\t</span>'),
			'Martin Stebbing'
		);
		assert.equal(stripHtmlTags(null), '');
	});

	it('summarizes gigtext, gigmedia, and other contributions while excluding non-credit gigtext types', () => {
		const index = buildCreditSummaryIndex({
			gigtexts: [
				{ type: 'review', credit: 'Alice', credit_date: '2020-05-01' },
				{ type: 'announcement', credit: '<a href="/foo">Alice</a>', credit_date: '2022-01-15' },
				{ type: 'bootlegger', credit: 'Alice', credit_date: '2023-01-01' },
				{ type: 'recording', credit: 'Alice', credit_date: '2023-01-01' },
				{ type: 'soundman', credit: 'Alice', credit_date: '2023-01-01' },
				{ type: 'review', credit: '-UNKNOWN-', credit_date: '2020-01-01' },
			],
			gigmedias: [
				{ type: 'pix', credit: 'alice', credit_date: '2024-03-10' },
				{ type: 'ticket', credit: 'Alice', credit_date: '0000-00-00 00:00:00' },
				{ type: 'poster', credit: 'Bob', credit_date: '2019-11-20' },
			],
			gigsongs: [
				{ mediaurl: 'https://example.com/1.mp3', mediacredit: 'Alice', added: '2024-04-01' },
				{ mediaurl: '', mediacredit: 'Alice', added: '2024-05-01' },
			],
		});

		const alice = lookupCreditSummary(index, 'Alice');
		assert.equal(alice.person, 'Alice');
		assert.equal(alice.gigtext, 2);
		assert.equal(alice.gigmedia, 2);
		assert.equal(alice.other, 1);
		assert.equal(alice.total, 5);
		assert.deepEqual(alice.gigtextTypes, { review: 1, announcement: 1 });
		assert.deepEqual(alice.gigmediaTypes, { pix: 1, ticket: 1 });
		assert.equal(alice.latestDate, '2024-04-01');

		const bob = lookupCreditSummary(index, 'bob');
		assert.equal(bob.gigtext, 0);
		assert.equal(bob.gigmedia, 1);
		assert.equal(bob.total, 1);

		const unknown = lookupCreditSummary(index, 'Nobody');
		assert.equal(unknown.person, 'Nobody');
		assert.equal(unknown.gigtext, 0);
		assert.equal(unknown.gigmedia, 0);
		assert.equal(unknown.other, 0);
		assert.equal(unknown.total, 0);
	});

	it('produces accurate gigtext and gigmedia counts from public/data JSON files', () => {
		const dataDir = path.resolve(__dirname, '../../public/data');
		const gigtexts = JSON.parse(fs.readFileSync(path.join(dataDir, 'gigtexts.json'), 'utf8')).results;
		const gigmedias = JSON.parse(fs.readFileSync(path.join(dataDir, 'gigmedias.json'), 'utf8')).results;
		const gigsongs = JSON.parse(fs.readFileSync(path.join(dataDir, 'gigsongs.json'), 'utf8')).results;

		const index = buildCreditSummaryIndex({ gigtexts, gigmedias, gigsongs });

		const dw = lookupCreditSummary(index, 'David Whittemore');
		assert.equal(dw.gigtext, 64);
		assert.equal(dw.gigmedia, 183);
		assert.equal(dw.other, 90);
		assert.equal(dw.total, 337);

		const pat = lookupCreditSummary(index, 'Pat Fish');
		assert.equal(pat.gigtext, 484);
		assert.equal(pat.gigmedia, 198);

		const woj = lookupCreditSummary(index, 'The Woj');
		assert.equal(woj.gigtext, 0);

		const brooksbank = lookupCreditSummary(index, 'Andrew Brooksbank');
		assert.equal(brooksbank.gigtext, 4);
		assert.equal(brooksbank.gigmedia, 81);
	});
});
