'use client';

/**
 * 러닝 상세의 경로 지도(#139): Leaflet + OpenStreetMap 타일(D70). history.tsx가 next/dynamic(ssr: false)으로만 부른다.
 * Leaflet은 window가 있어야 하고, 지도를 열 때만 불러오려고 이 파일 밖에서는 import하지 않는다.
 * 타일 주소·출처 표시는 OSM 타일 이용 정책을 따른다(https://operations.osmfoundation.org/policies/tiles/).
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { getRunRoute } from '@/app/(main)/actions';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function RunMap({ runId }: { runId: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: L.Map | undefined;
    // 응답보다 먼저 상세를 닫으면 지도를 만들지 않는다
    let closed = false;
    getRunRoute(runId)
      .then((res) => {
        if (closed || !box.current) return;
        if (!res.ok) return setFailed(true);
        map = L.map(box.current);
        L.tileLayer(TILE_URL, { attribution: ATTRIBUTION }).addTo(map);
        const line = L.polyline(res.points, { className: 'route', weight: 4 }).addTo(map);
        map.fitBounds(line.getBounds(), { padding: [20, 20] });
      })
      .catch(() => !closed && setFailed(true));
    return () => {
      closed = true;
      map?.remove();
    };
  }, [runId]);

  if (failed) return <p className="lead">지도를 불러오지 못했어요. 앱을 다시 열어 보세요.</p>;
  return <div ref={box} className="map" role="region" aria-label="달리기 경로 지도" />;
}
