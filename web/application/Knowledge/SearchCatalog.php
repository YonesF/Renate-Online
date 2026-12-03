<?php

declare(strict_types=1);

namespace App\Knowledge;

/** Curated help topics shared by live suggestions and full-text search. */
final class SearchCatalog
{
    /**
     * @return list<array{slug: string, url: string, title: string, summary: string, markdown: string, keywords: string, category_name: string}>
     */
    public static function documents(): array
    {
        $path = dirname(__DIR__, 2) . '/public/assets/search-catalog.json';
        $json = file_get_contents($path);
        if (!is_string($json)) {
            return [];
        }

        $entries = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
        if (!is_array($entries)) {
            return [];
        }

        $documents = [];
        foreach ($entries as $entry) {
            if (!is_array($entry)
                || !is_string($entry['title'] ?? null)
                || !is_string($entry['desc'] ?? null)
                || !is_string($entry['badge'] ?? null)
                || !is_string($entry['url'] ?? null)
                || !is_string($entry['keywords'] ?? null)
            ) {
                continue;
            }

            $documents[] = [
                'slug' => $entry['url'],
                'url' => $entry['url'],
                'title' => $entry['title'],
                'summary' => $entry['desc'],
                'markdown' => $entry['desc'],
                'keywords' => $entry['keywords'],
                'category_name' => $entry['badge'],
                'search_source' => 'catalog',
            ];
        }

        return $documents;
    }
}
