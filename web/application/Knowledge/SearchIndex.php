<?php

declare(strict_types=1);

namespace App\Knowledge;

/** Ranks the published help documents for a visitor's query. */
final class SearchIndex
{
    private const array STOP_WORDS = [
        'a', 'at', 'av', 'bare', 'ble', 'de', 'den', 'der', 'det', 'du', 'en', 'et', 'er',
        'for', 'fra', 'har', 'hva', 'hvordan', 'hvor', 'hvorfor', 'i', 'ikke', 'jeg', 'kan',
        'med', 'min', 'og', 'om', 'pa', 'seg', 'som', 'til', 'under', 'ved', 'vi',
    ];

    /**
     * @param list<array<string, mixed>> $documents
     * @return list<SearchResult>
     */
    public function search(string $query, array $documents): array
    {
        $normalizedQuery = self::normalize($query);
        $terms = array_values(array_unique(array_filter(
            preg_split('/\s+/', $normalizedQuery) ?: [],
            static fn (string $term): bool => strlen($term) >= 2 && !in_array($term, self::STOP_WORDS, true),
        )));
        if ($terms === []) {
            return [];
        }

        /** @var list<array{document: array<string, mixed>, title: string, summary: string, plainText: string, titleText: string, summaryText: string, bodyText: string}> $indexedDocuments */
        $indexedDocuments = [];
        $documentFrequency = array_fill_keys($terms, 0);
        $articleCount = 0;
        foreach ($documents as $document) {
            $title = (string) ($document['title'] ?? '');
            $summary = (string) ($document['summary'] ?? '');
            $category = (string) ($document['category_name'] ?? '');
            $keywords = (string) ($document['keywords'] ?? '');
            $markdown = (string) ($document['markdown'] ?? '');
            $plainText = self::plainText($markdown);
            $titleText = self::normalize($title);
            $summaryText = self::normalize($summary . ' ' . $category);
            $bodyText = self::normalize($summary . ' ' . $category . ' ' . $keywords . ' ' . $plainText);
            if (($document['search_source'] ?? 'article') === 'article') {
                $articleCount++;
                foreach ($terms as $term) {
                    if (self::occurrences($titleText . ' ' . $bodyText, $term) > 0) {
                        $documentFrequency[$term]++;
                    }
                }
            }
            $indexedDocuments[] = compact('document', 'title', 'summary', 'plainText', 'titleText', 'summaryText', 'bodyText');
        }

        $ranked = [];
        foreach ($indexedDocuments as $indexed) {
            $document = $indexed['document'];
            $title = $indexed['title'];
            $summary = $indexed['summary'];
            $plainText = $indexed['plainText'];
            $titleText = $indexed['titleText'];
            $summaryText = $indexed['summaryText'];
            $bodyText = $indexed['bodyText'];
            $score = 0;
            $matchedTerms = 0;

            foreach ($terms as $term) {
                $titleMatches = self::occurrences($titleText, $term);
                $bodyMatches = self::occurrences($bodyText, $term);
                $summaryMatches = self::occurrences($summaryText, $term);
                $isCommonArticleWord = ($document['search_source'] ?? 'article') === 'article'
                    && $articleCount > 0
                    && $documentFrequency[$term] / $articleCount > 0.35;
                if ($isCommonArticleWord && $titleMatches === 0 && $summaryMatches === 0) {
                    continue;
                }
                if ($titleMatches === 0 && $bodyMatches === 0) {
                    continue;
                }

                $matchedTerms++;
                $score += $titleMatches > 0 ? 14 : 0;
                $score += min($bodyMatches, 4) * 2;
            }

            if ($matchedTerms === 0) {
                continue;
            }
            if (str_contains($titleText, $normalizedQuery)) {
                $score += 24;
            }
            if (count($terms) > 1 && str_contains($bodyText, $normalizedQuery)) {
                $score += 8;
            }
            if ($matchedTerms === count($terms)) {
                $score += 10;
            }

            $ranked[] = [
                'result' => new SearchResult(
                    url: (string) ($document['url'] ?? '/artikkel/' . (string) ($document['slug'] ?? '')),
                    title: $title,
                    categoryName: (string) ($document['category_name'] ?? ''),
                    excerpt: self::excerpt($plainText, $terms, $summary),
                    score: $score,
                ),
                'title' => $title,
            ];
        }

        usort($ranked, static fn (array $a, array $b): int =>
            $b['result']->score <=> $a['result']->score ?: strcasecmp($a['title'], $b['title'])
        );

        $results = [];
        $seenUrls = [];
        foreach ($ranked as $entry) {
            $result = $entry['result'];
            if (isset($seenUrls[$result->url])) {
                continue;
            }

            $seenUrls[$result->url] = true;
            $results[] = $result;
            if (count($results) === 10) {
                break;
            }
        }

        return $results;
    }

    private static function normalize(string $text): string
    {
        $text = mb_strtolower($text, 'UTF-8');
        $text = strtr($text, [
            'venyl' => 'vinyl', 'sublemer' => 'sublimer', 'sublimir' => 'sublimer',
            'varmpress' => 'varmepress', 'varmeinstill' => 'varmeinnstill',
        ]);
        $text = strtr($text, [
            'æ' => 'ae', 'ø' => 'o', 'å' => 'a',
            'é' => 'e', 'è' => 'e', 'ê' => 'e', 'á' => 'a', 'à' => 'a',
            'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'í' => 'i', 'ú' => 'u',
        ]);
        $text = preg_replace('/[^a-z0-9]+/', ' ', $text) ?? $text;

        return trim(preg_replace('/\s+/', ' ', $text) ?? $text);
    }

    private static function occurrences(string $text, string $term): int
    {
        $pattern = '/(?<![a-z0-9])' . preg_quote($term, '/') . '[a-z0-9]*/';
        $matches = preg_match_all($pattern, $text);
        if ($matches > 0 || strlen($term) < 5) {
            return max(0, $matches);
        }

        $stem = substr($term, 0, max(4, strlen($term) - 2));
        $stemPattern = '/(?<![a-z0-9])' . preg_quote($stem, '/') . '[a-z0-9]*/';

        return max(0, preg_match_all($stemPattern, $text));
    }

    private static function plainText(string $markdown): string
    {
        $text = preg_replace('/```.*?```/s', ' ', $markdown) ?? $markdown;
        $text = preg_replace('/!\[([^\]]*)\]\([^)]+\)/', '$1', $text) ?? $text;
        $text = preg_replace('/\[([^\]]+)\]\([^)]+\)/', '$1', $text) ?? $text;
        $text = preg_replace('/^#{1,6}\s*/m', '', $text) ?? $text;
        $text = preg_replace('/^\s*(?:[-+*]|\d+[.)])\s+/m', '', $text) ?? $text;
        $text = preg_replace('/https?:\/\/\S+/', ' ', $text) ?? $text;
        $text = preg_replace('/[*_~`>#|]/', ' ', $text) ?? $text;

        $lines = preg_split('/\R/u', $text) ?: [];
        $lines = array_map(
            static fn (string $line): string => trim(preg_replace('/\s+/', ' ', $line) ?? $line),
            $lines,
        );

        return trim(preg_replace('/\n{2,}/', "\n\n", implode("\n", $lines)) ?? implode("\n", $lines));
    }

    /**
     * @param list<string> $terms
     */
    private static function excerpt(string $text, array $terms, string $summary): string
    {
        $best = '';
        $bestScore = 0;
        foreach (preg_split('/\n{2,}/', $text) ?: [] as $block) {
            $block = trim(preg_replace('/\s+/', ' ', $block) ?? $block);
            if (mb_strlen($block, 'UTF-8') < 24) {
                continue;
            }

            $normalizedBlock = self::normalize($block);
            $score = 0;
            foreach ($terms as $term) {
                $score += self::occurrences($normalizedBlock, $term) > 0 ? 1 : 0;
            }
            if ($score > $bestScore) {
                $best = $block;
                $bestScore = $score;
            }
        }

        return self::truncate($best !== '' ? $best : ($summary !== '' ? $summary : $text));
    }

    private static function truncate(string $text): string
    {
        if (mb_strlen($text, 'UTF-8') <= 220) {
            return $text;
        }

        $excerpt = mb_substr($text, 0, 220, 'UTF-8');
        $space = mb_strrpos($excerpt, ' ', 0, 'UTF-8');

        return rtrim(mb_substr($excerpt, 0, $space === false ? 220 : $space, 'UTF-8'), ' ,;:') . '…';
    }
}
