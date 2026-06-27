import { useState, useCallback } from "react";

const API_BASE = "http://localhost:8000";

export function useAuditData() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const startAudit = useCallback(async (url, maxPages = 400, maxDepth = 5) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/api/audits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, max_pages: maxPages, max_depth: maxDepth })
      });
      if (!response.ok) throw new Error("Failed to initiate audit");
      const data = await response.json();
      return data; // returns { audit_id, status }
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchStatus = useCallback(async (auditId) => {
    try {
      const response = await fetch(`${API_BASE}/api/audits/${auditId}/status`);
      if (!response.ok) throw new Error("Failed to fetch audit status");
      return await response.json();
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, []);

  const fetchJourney = useCallback(async (auditId) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/audits/${auditId}/journey`);
      if (!response.ok) throw new Error("Failed to fetch journey steps");
      return await response.json();
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPages = useCallback(async (auditId, page = 1, pageSize = 20, search = "") => {
    setLoading(true);
    try {
      const url = new URL(`${API_BASE}/api/audits/${auditId}/pages`);
      url.searchParams.append("page", page);
      url.searchParams.append("page_size", pageSize);
      if (search) url.searchParams.append("search", search);

      const response = await fetch(url.toString());
      if (!response.ok) throw new Error("Failed to fetch pages list");
      return await response.json();
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPageDetail = useCallback(async (auditId, pageId) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/audits/${auditId}/pages/${pageId}`);
      if (!response.ok) throw new Error("Failed to fetch page details");
      return await response.json();
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchGraph = useCallback(async (auditId) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/audits/${auditId}/graph`);
      if (!response.ok) throw new Error("Failed to fetch site graph");
      return await response.json();
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    startAudit,
    fetchStatus,
    fetchJourney,
    fetchPages,
    fetchPageDetail,
    fetchGraph,
    loading,
    error
  };
}
