// Check story visibility separately, before offering or serving a locked episode.
export function isLockedEpisode(episode?: {published: number, is_public: number, bytes: number}) {
  return !!episode && !!episode.published && !episode.is_public && episode.bytes > 0;
}

export const membershipScope = 'Nghe tất cả các tập đã khóa trong những truyện bạn có quyền xem.';
