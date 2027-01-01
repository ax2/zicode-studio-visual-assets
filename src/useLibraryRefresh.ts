import { useCallback, useState } from "react";

// Page changes unmount the tiles. Metadata changes read them back in place.
// Only changes to searchable content should invalidate a library-wide ranking.
export function useLibraryRefresh() {
  const [pageRefresh, setPageRefresh] = useState(0);
  const [metadataRevision, setMetadataRevision] = useState(0);
  const [searchRevision, setSearchRevision] = useState(0);

  const refreshPage = useCallback(() => setPageRefresh(value => value + 1), []);
  const refreshMetadata = useCallback(() => setMetadataRevision(value => value + 1), []);
  const refreshLibrary = useCallback(() => {
    setSearchRevision(value => value + 1);
    refreshPage();
  }, [refreshPage]);
  const refreshTags = useCallback(() => {
    setSearchRevision(value => value + 1);
    refreshMetadata();
  }, [refreshMetadata]);

  return {
    pageRefresh, refresh: pageRefresh + metadataRevision, searchRevision,
    refreshPage, refreshMetadata, refreshLibrary, refreshTags,
  };
}
