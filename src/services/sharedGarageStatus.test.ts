import { beforeEach, expect, it, jest } from '@jest/globals';
import { getRemoteUserId } from '../state/remoteState';
import { changeSharedGarageStatus, editSharedGarage, readSharedGarageStatus, resolveSharedGarageChange } from './sharedGarageStatus';
import { createInitialState } from '../domain/model';
const account='11111111-1111-4111-8111-111111111111';
const request='22222222-2222-4222-8222-222222222222';
const mockRead=jest.fn<() => Promise<{ data: unknown; error: unknown }>>();
const mockRpc=jest.fn<(name: string,args: unknown) => Promise<{ data: unknown; error: unknown }>>();
jest.mock('../state/remoteState',()=>({getRemoteUserId:jest.fn()}));
jest.mock('../lib/supabase',()=>({supabase:{from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:mockRead})})})}),rpc:(...args:[string,unknown])=>mockRpc(...args)}}));
beforeEach(()=>{jest.clearAllMocks();jest.mocked(getRemoteUserId).mockResolvedValue(account)});
it('consulta somente a vaga e conta solicitadas',async()=>{
  mockRead.mockResolvedValueOnce({data:{id:'vaga-1',owner_id:account,revision:3,active:true},error:null});
  await expect(readSharedGarageStatus(account,'vaga-1')).resolves.toEqual({revision:3,active:true});
  mockRead.mockResolvedValueOnce({data:{id:'outra',owner_id:account,revision:3,active:true},error:null});
  await expect(readSharedGarageStatus(account,'vaga-1')).rejects.toThrow('inválida');
});
it('verifica a revisão e resposta de uma alteração confirmada',async()=>{
  mockRpc.mockResolvedValueOnce({data:[{result_revision:4,result_active:false}],error:null});
  await expect(changeSharedGarageStatus(account,'vaga-1',3,false,request)).resolves.toEqual({revision:4,active:false});
  mockRpc.mockResolvedValueOnce({data:[{result_revision:9,result_active:false}],error:null});
  await expect(changeSharedGarageStatus(account,'vaga-1',3,false,request)).rejects.toThrow('inválida');
});
it('recusa alteração quando a conta muda durante o pedido',async()=>{
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce('33333333-3333-4333-8333-333333333333');
  mockRpc.mockResolvedValueOnce({data:[{result_revision:4,result_active:false}],error:null});
  await expect(changeSharedGarageStatus(account,'vaga-1',3,false,request)).rejects.toThrow('conta mudou');
});
it('exige autorização e valida revisão ao editar uma vaga pausada',async()=>{
  const initial=createInitialState().garages[0];
  if(!initial) throw new Error('Vaga de teste ausente');
  const garage={...initial,ownerId:'local',active:false,photos:['file:///a.jpg','file:///b.jpg','file:///c.jpg']};
  await expect(editSharedGarage(account,garage,3,request,false)).rejects.toThrow('autorização');
  expect(mockRpc).not.toHaveBeenCalled();
  mockRpc.mockResolvedValueOnce({data:[{result_revision:4}],error:null});
  await expect(editSharedGarage(account,garage,3,request,true)).resolves.toBe(4);
  expect(mockRpc).toHaveBeenCalledWith('edit_shared_garage',expect.objectContaining({p_id:garage.id,p_expected:3,p_request:request}));
});
it('aceita apenas resolução confirmada coerente com a tentativa',async()=>{
  const pending={kind:'status' as const,garageId:'vaga-1',expectedRevision:3,requestId:request,active:false};
  mockRpc.mockResolvedValueOnce({data:[{result_status:'cancelled',result_revision:null}],error:null});
  await expect(resolveSharedGarageChange(account,pending)).resolves.toEqual({status:'cancelled',revision:null});
  expect(mockRpc).toHaveBeenCalledWith('resolve_shared_garage_change',expect.objectContaining({p_id:'vaga-1',p_expected:3,p_active:false,p_data:null}));
  mockRpc.mockResolvedValueOnce({data:[{result_status:'applied',result_revision:9}],error:null});
  await expect(resolveSharedGarageChange(account,pending)).rejects.toThrow('inválida');
});
