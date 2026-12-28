"""
Geocoding service for looking up school addresses using Google Maps API.
Caches results to minimize API calls.
"""

import os
import json
import urllib.request
import urllib.parse
from typing import Optional, Dict, Any
from dotenv import load_dotenv

load_dotenv()

# Cache file for geocoding results
CACHE_FILE = os.path.join(os.path.dirname(__file__), "geocode_cache.json")

class GeocodingService:
    def __init__(self):
        self.api_key = os.environ.get("GOOGLE_MAPS_API_KEY", "")
        self.cache: Dict[str, Any] = self._load_cache()

    def _load_cache(self) -> Dict[str, Any]:
        if os.path.exists(CACHE_FILE):
            try:
                with open(CACHE_FILE, 'r') as f:
                    return json.load(f)
            except:
                return {}
        return {}

    def _save_cache(self):
        try:
            with open(CACHE_FILE, 'w') as f:
                json.dump(self.cache, f, indent=2)
        except Exception as e:
            print(f"Warning: Could not save geocode cache: {e}")

    def _make_request(self, url: str) -> Optional[Dict]:
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Catering/1.0",
                    "Accept": "application/json"
                }
            )
            with urllib.request.urlopen(req, timeout=10) as response:
                return json.loads(response.read().decode('utf-8'))
        except Exception as e:
            print(f"Geocoding API error: {e}")
            return None

    def geocode_school(self, school_name: str, suburb: Optional[str] = None) -> Optional[Dict[str, Any]]:
        """
        Look up a school by name and optional suburb.
        Returns dict with: latitude, longitude, formatted_address, place_id
        """
        # Check cache first
        cache_key = f"{school_name}|{suburb or ''}"
        if cache_key in self.cache:
            return self.cache[cache_key]

        if not self.api_key:
            print("Warning: GOOGLE_MAPS_API_KEY not set, skipping geocoding")
            return None

        # Build search query
        query = school_name
        if suburb:
            query += f", {suburb}"
        query += ", Australia"

        # URL encode the query
        encoded_query = urllib.parse.quote(query)
        url = f"https://maps.googleapis.com/maps/api/geocode/json?address={encoded_query}&key={self.api_key}"

        data = self._make_request(url)

        if not data or data.get("status") != "OK":
            print(f"Geocoding failed for '{query}': {data.get('status') if data else 'no response'}")
            return None

        results = data.get("results", [])
        if not results:
            return None

        # Get the first result
        result = results[0]
        location = result.get("geometry", {}).get("location", {})

        geocoded_data = {
            "latitude": location.get("lat"),
            "longitude": location.get("lng"),
            "formatted_address": result.get("formatted_address"),
            "place_id": result.get("place_id")
        }

        # Cache the result
        self.cache[cache_key] = geocoded_data
        self._save_cache()

        return geocoded_data

    def geocode_address(self, address: str) -> Optional[Dict[str, Any]]:
        """Geocode a generic address string."""
        cache_key = address
        if cache_key in self.cache:
            return self.cache[cache_key]

        if not self.api_key:
            return None

        encoded_query = urllib.parse.quote(address)
        url = f"https://maps.googleapis.com/maps/api/geocode/json?address={encoded_query}&key={self.api_key}"

        data = self._make_request(url)

        if not data or data.get("status") != "OK":
            return None

        results = data.get("results", [])
        if not results:
            return None

        result = results[0]
        location = result.get("geometry", {}).get("location", {})

        geocoded_data = {
            "latitude": location.get("lat"),
            "longitude": location.get("lng"),
            "formatted_address": result.get("formatted_address"),
            "place_id": result.get("place_id")
        }

        self.cache[cache_key] = geocoded_data
        self._save_cache()

        return geocoded_data

# Singleton instance
_geocoding_service: Optional[GeocodingService] = None

def get_geocoding_service() -> GeocodingService:
    global _geocoding_service
    if _geocoding_service is None:
        _geocoding_service = GeocodingService()
    return _geocoding_service
