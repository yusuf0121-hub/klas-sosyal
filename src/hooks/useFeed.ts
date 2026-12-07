import { useCallback, useEffect, useState } from 'react';
import { supabase, type Post } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

export function useFeed(followingOnly = false) {
  const { user } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pageSize = 20;

  const loadPosts = useCallback(async (nextPage = 0) => {
    const isAppend = nextPage > 0;
    if (isAppend) setLoadingMore(true); else setLoading(true);
    setError(null);
    const [{ data: hiddenRows }, { data: follows }] = await Promise.all([
      user ? supabase.from('hidden_posts').select('post_id').eq('user_id', user.id) : Promise.resolve({ data: [], error: null }),
      followingOnly && user ? supabase.from('follows').select('following_id').eq('follower_id', user.id) : Promise.resolve({ data: [], error: null }),
    ]);
    const hiddenIds = new Set((hiddenRows ?? []).map((row) => row.post_id));
    const followedIds = (follows ?? []).map((row) => row.following_id);
    if (followingOnly && followedIds.length === 0) {
      setPosts([]);
      setHasMore(false);
      setPage(0);
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    let postsQuery = supabase.from('posts').select('*, profile:profiles!posts_user_id_fkey(*)').order('created_at', { ascending: false }).range(nextPage * pageSize, nextPage * pageSize + pageSize - 1);
    if (followingOnly) postsQuery = postsQuery.in('user_id', followedIds);
    const { data: fetchedPosts, error: err } = await postsQuery;
    const data = (fetchedPosts ?? []).filter((post) => !hiddenIds.has(post.id));

    if (err) {
      setError('Gönderiler yüklenemedi.');
      if (!isAppend) setPosts([]);
      setLoading(false);
      setLoadingMore(false);
      return;
    }

    const postIds = (data ?? []).map((p) => p.id);
    if (postIds.length === 0) {
      if (!isAppend) setPosts([]);
      setPage(nextPage);
      setHasMore((fetchedPosts ?? []).length === pageSize);
      setLoading(false);
      setLoadingMore(false);
      return;
    }

    const [{ data: likes }, { data: myLikes }, { data: comments }, { data: shares }, { data: mySaves }] = await Promise.all([
      supabase.from('likes').select('post_id').in('post_id', postIds),
      user
        ? supabase.from('likes').select('post_id').in('post_id', postIds).eq('user_id', user.id)
        : Promise.resolve({ data: [], error: null }),
      supabase.from('comments').select('post_id').in('post_id', postIds),
      supabase.from('shares').select('post_id').in('post_id', postIds),
      user
        ? supabase.from('saved_posts').select('post_id').in('post_id', postIds).eq('user_id', user.id)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const likeMap = new Map<string, number>();
    (likes ?? []).forEach((l) => likeMap.set(l.post_id, (likeMap.get(l.post_id) ?? 0) + 1));

    const myLikeSet = new Set((myLikes ?? []).map((l) => l.post_id));

    const commentMap = new Map<string, number>();
    (comments ?? []).forEach((c) => commentMap.set(c.post_id, (commentMap.get(c.post_id) ?? 0) + 1));

    const shareMap = new Map<string, number>();
    (shares ?? []).forEach((s) => shareMap.set(s.post_id, (shareMap.get(s.post_id) ?? 0) + 1));

    const mySaveSet = new Set((mySaves ?? []).map((s) => s.post_id));

    const enriched: Post[] = (data ?? []).map((p) => ({
      ...p,
      profile: p.profile as Post['profile'],
      like_count: likeMap.get(p.id) ?? 0,
      comment_count: commentMap.get(p.id) ?? 0,
      share_count: shareMap.get(p.id) ?? 0,
      liked_by_me: myLikeSet.has(p.id),
      saved_by_me: mySaveSet.has(p.id),
    }));

    setHasMore((fetchedPosts ?? []).length === pageSize);
    setPage(nextPage);
    setPosts((current) => isAppend ? [...current, ...enriched] : enriched);
    setLoading(false);
    setLoadingMore(false);
  }, [followingOnly, user]);

  const loadMore = useCallback(() => {
    if (!loading && !loadingMore && hasMore) void loadPosts(page + 1);
  }, [hasMore, loadPosts, loading, loadingMore, page]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  return { posts, loading, loadingMore, hasMore, error, reload: () => loadPosts(0), loadMore };
}

export function useReels() {
  const { user } = useAuth();
  const [reels, setReels] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const pageSize = 12;

  const loadReels = useCallback(async (nextPage = 0) => {
    if (nextPage === 0) setLoading(true); else setLoadingMore(true);
    const from = nextPage * pageSize;
    const { data } = await supabase
      .from('posts')
      .select('*, profile:profiles!posts_user_id_fkey(*)')
      .not('video_url', 'is', null)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);

    const postIds = (data ?? []).map((p) => p.id);
    if (postIds.length === 0) {
      setHasMore(false);
      setLoading(false); setLoadingMore(false);
      return;
    }
    setHasMore(postIds.length === pageSize);
    const [{ data: likes }, { data: myLikes }, { data: comments }] = await Promise.all([
      supabase.from('likes').select('post_id').in('post_id', postIds),
      user ? supabase.from('likes').select('post_id').in('post_id', postIds).eq('user_id', user.id) : Promise.resolve({ data: [], error: null }),
      supabase.from('comments').select('post_id').in('post_id', postIds),
    ]);
    const likeMap = new Map<string, number>();
    (likes ?? []).forEach((l) => likeMap.set(l.post_id, (likeMap.get(l.post_id) ?? 0) + 1));
    const myLikeSet = new Set((myLikes ?? []).map((l) => l.post_id));
    const commentMap = new Map<string, number>();
    (comments ?? []).forEach((c) => commentMap.set(c.post_id, (commentMap.get(c.post_id) ?? 0) + 1));
    const enriched = (data ?? []).map((p) => ({ ...p, profile: p.profile as Post['profile'], like_count: likeMap.get(p.id) ?? 0, comment_count: commentMap.get(p.id) ?? 0, liked_by_me: myLikeSet.has(p.id) }));
    setReels((previous) => nextPage === 0 ? enriched : [...previous, ...enriched]);
    setPage(nextPage); setLoading(false); setLoadingMore(false);
  }, [user]);

  useEffect(() => { loadReels(0); }, [loadReels]);
  const loadMore = useCallback(() => { if (!loadingMore && hasMore) loadReels(page + 1); }, [hasMore, loadReels, loadingMore, page]);
  return { reels, loading, loadingMore, hasMore, loadMore, reload: () => loadReels(0) };
}
