from abc import ABC, abstractmethod
class RetailerConnector(ABC):
    retailer_name: str
    @abstractmethod
    def fetch_catalogue(self, **kwargs): """Return normalised listings from an authorised retailer source."""
class WoolworthsConnector(RetailerConnector):
    retailer_name='Woolworths'
    def fetch_catalogue(self, **kwargs): raise NotImplementedError('No authorised live feed configured. Use CSV/manual import.')
class ColesConnector(RetailerConnector):
    retailer_name='Coles'
    def fetch_catalogue(self, **kwargs): raise NotImplementedError('No authorised live feed configured. Use CSV/manual import.')
