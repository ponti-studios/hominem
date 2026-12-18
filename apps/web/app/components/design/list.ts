import { ListItems, ListPagination, ListRoot, ListRow, ListSearch } from './lists';

export const List = Object.assign(ListRoot, {
  Search: ListSearch,
  Items: ListItems,
  Row: ListRow,
  Pagination: ListPagination,
});
