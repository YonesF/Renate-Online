<?php

declare(strict_types=1);

use App\Http\Response;
use App\Pages\HelpPage;

return new class extends HelpPage {
    /** GET /sok?q=... */
    public function execute(): Response
    {
        $value = $this->context->request->query['q'] ?? '';
        $query = is_string($value) ? trim($value) : '';
        $query = mb_substr($query, 0, 120, 'UTF-8');

        return $this->html('search.twig', [
            'query' => $query,
            'results' => $query === '' ? [] : $this->library()->search($query, self::AUDIENCES),
        ]);
    }
};
