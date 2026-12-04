import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Card, GarageArt, Icon, Row, Screen, Txt } from '../ui/components';
import { colors } from '../ui/theme';

const pages = [
  { title: 'Encontre uma vaga', icon: 'search' as const, text: 'Em Explorar, veja o mapa ou a lista, use os filtros e toque em uma vaga para conhecer os detalhes.' },
  { title: 'Experimente uma reserva', icon: 'calendar' as const, text: 'Escolha período e veículo, leia os documentos e confirme. Nesta versão, reservas e pagamentos são simulados e não garantem uma vaga real.' },
  { title: 'Cadastre seu espaço', icon: 'home' as const, text: 'Em Perfil, escolha Proprietário. Na aba Vagas, cadastre um espaço privado, inclua fotos e confirme que tem autorização. Nesta versão, o cadastro não é anunciado para outras pessoas.' },
  { title: 'Acompanhe seus dados', icon: 'user' as const, text: 'Use Reservas para consultar suas experiências e Perfil para alternar entre Motorista e Proprietário. Você pode rever este tutorial pelo Perfil.' },
];

export function TutorialScreen({ onFinish }: { onFinish: () => void | Promise<void> }) {
  const [page, setPage] = useState(0);
  const current = pages[page];
  if (!current) return null;
  const last = page === pages.length - 1;
  return <Screen testID="tutorial-screen">
    <View style={{ alignItems: 'flex-end' }}><Pressable accessibilityRole="button" accessibilityLabel="Pular tutorial" onPress={() => { void onFinish(); }} style={{ padding: 10 }}><Txt variant="label" color={colors.primary}>Pular</Txt></Pressable></View>
    <GarageArt theme="blue" compact />
    <View style={{ gap: 8 }}><Txt variant="small" color={colors.muted}>PASSO {page + 1} DE {pages.length}</Txt><Txt variant="title" style={{ fontSize: 30, lineHeight: 37 }}>{current.title}</Txt><Txt color={colors.muted}>{current.text}</Txt></View>
    <Card><Row><View style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.orangeLight }}><Icon name={current.icon} size={23} /></View><Txt variant="label" style={{ flex: 1 }}>{page === 0 ? 'Um espaço para sua próxima parada.' : page === 1 ? 'Confira os dados antes de confirmar.' : page === 2 ? 'Anuncie com responsabilidade.' : 'Tudo em um só aplicativo.'}</Txt></Row></Card>
    <Row style={{ justifyContent: 'center' }} accessibilityLabel={`Passo ${page + 1} de ${pages.length}`}>{pages.map((item, index) => <View key={item.title} style={{ width: index === page ? 24 : 8, height: 8, borderRadius: 8, backgroundColor: index === page ? colors.orange : colors.line }} />)}</Row>
    <Button title={last ? 'Começar' : 'Próximo'} icon={last ? 'check' : 'arrow-right'} onPress={() => { if (last) return onFinish(); setPage(value => value + 1); }} />
    {page > 0 && <Button title="Voltar" variant="secondary" onPress={() => setPage(value => value - 1)} />}
  </Screen>;
}
