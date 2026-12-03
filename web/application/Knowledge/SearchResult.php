<?php

declare(strict_types=1);

namespace App\Knowledge;

final readonly class SearchResult
{
    public function __construct(
        public string $url,
        public string $title,
        public string $categoryName,
        public string $excerpt,
        public int $score,
    ) {
    }
}
