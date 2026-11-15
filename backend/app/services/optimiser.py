def optimise(items, store_penalty=0.0):
    totals={'Woolworths':0.0,'Coles':0.0,'split':0.0}
    coverage={'Woolworths':True,'Coles':True}; chosen=[]; stores=set()
    for item in items:
        prices=item.get('prices',{}); q=item.get('quantity',1)
        w,c=prices.get('Woolworths'),prices.get('Coles')
        if w is None: coverage['Woolworths']=False
        else: totals['Woolworths']+=w*q
        if c is None: coverage['Coles']=False
        else: totals['Coles']+=c*q
        available=[(p,s) for p,s in ((w,'Woolworths'),(c,'Coles')) if p is not None]
        if available:
            p,s=min(available); totals['split']+=p*q; stores.add(s)
            chosen.append({'product_id':item.get('product_id'),'retailer':s,'unit_price':p,'quantity':q})
        else: chosen.append({'product_id':item.get('product_id'),'retailer':None,'unit_price':None,'quantity':q})
    penalty=max(0,len(stores)-1)*max(0,store_penalty)
    totals['split']+=penalty
    result={k:round(v,2) for k,v in totals.items()}
    for retailer in ('Woolworths','Coles'):
        if items and not coverage[retailer]: result[retailer]=None
    return {'totals':result,'store_count':len(stores),'store_penalty':round(penalty,2),'choices':chosen,'unpriced_items':sum(1 for x in chosen if x['retailer'] is None),'partial_split':any(x['retailer'] is None for x in chosen)}
