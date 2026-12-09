from app.services.pricing import unit_price
from app.services.matching import match_confidence
from app.services.optimiser import optimise

def test_unit_price_per_litre(): assert unit_price(3.5,2,'L')==1.75
def test_unit_price_per_kg(): assert unit_price(4,500,'g')==8
def test_unknown_unit(): assert unit_price(3,2,'box') is None
def test_barcode_match(): assert match_confidence({'barcode':'123'},{'barcode':'123'})==1.0
def test_name_only_does_not_match(): assert match_confidence({'name':'Milk'},{'name':'Milk'})==0

def test_split_basket_penalty():
    result=optimise([{'product_id':1,'quantity':2,'prices':{'Woolworths':4,'Coles':3}},{'product_id':2,'quantity':1,'prices':{'Woolworths':5,'Coles':7}}],5)
    assert result['totals']=={'Woolworths':13,'Coles':13,'Aldi':None,'split':16}
    assert result['store_count']==2 and result['store_penalty']==5

def test_missing_prices():
    result=optimise([{'product_id':1,'quantity':1,'prices':{}}])
    assert result['unpriced_items']==1

def test_single_retailer_total_is_unknown_when_item_unavailable():
    result=optimise([{'product_id':1,'quantity':1,'prices':{'Woolworths':2}}])
    assert result['totals']['Woolworths']==2
    assert result['totals']['Coles'] is None



def test_three_retailer_basket_includes_aldi_in_totals_and_split():
    result = optimise([
        {'product_id': 1, 'quantity': 2, 'prices': {'Woolworths': 4, 'Coles': 3, 'Aldi': 2.5}},
        {'product_id': 2, 'quantity': 1, 'prices': {'Woolworths': 5, 'Coles': 7, 'Aldi': 6}},
    ], 5)
    assert result['totals'] == {'Woolworths': 13, 'Coles': 13, 'Aldi': 11, 'split': 15}
    assert result['store_count'] == 2
    assert [choice['retailer'] for choice in result['choices']] == ['Aldi', 'Woolworths']
