import { existsSync } from 'node:fs';

import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import checkFile from 'eslint-plugin-check-file';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const local = {
  rules: {
    'named-render-callbacks': {
      create: (context) => ({
        'JSXAttribute[name.name=/^render[A-Z]/] > JSXExpressionContainer > :matches(ArrowFunctionExpression, FunctionExpression)':
          (node) =>
            context.report({
              node,
              message: 'Pass a named function to render props.',
            }),
      }),
    },
    'imports-first': {
      create: (context) => ({
        'Program > :not(ImportDeclaration):not(ExpressionStatement[directive]) ~ ImportDeclaration':
          (node) =>
            context.report({
              node,
              message:
                'Place imports before module declarations and statements.',
            }),
      }),
    },
    'query-usecase-boundary': {
      create: (context) => ({
        ':matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression)[source.value=/^@tanstack\\/react-query($|\\/)/]':
          (node) =>
            context.report({
              node,
              message: 'Import React Query only from application/usecases.',
            }),
      }),
    },
    'component-filename-export': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Require a TSX component export to match its filename',
        },
        schema: [],
        messages: {
          invalid:
            'Component files must export one component whose name matches the filename.',
        },
      },
      create(context) {
        if (context.filename.includes('/__test__/')) return {};
        const filename = context.filename
          .split('/')
          .at(-1)
          ?.replace(/\.tsx$/u, '');
        return {
          Program(node) {
            const matchingExport = node.body.some(
              (statement) =>
                statement.type === 'ExportNamedDeclaration' &&
                statement.declaration?.type === 'VariableDeclaration' &&
                statement.declaration.declarations.some(
                  (declaration) =>
                    declaration.id.type === 'Identifier' &&
                    declaration.id.name === filename,
                ),
            );
            if (filename && !matchingExport)
              context.report({ node, messageId: 'invalid' });
          },
        };
      },
    },
    'core-class-layout': {
      meta: {
        type: 'problem',
        docs: { description: 'Require domain core modules to export a class' },
        schema: [],
        messages: {
          invalid: 'A *Core.ts module must export a matching class.',
        },
      },
      create(context) {
        const filename = context.filename
          .split('/')
          .at(-1)
          ?.replace(/\.ts$/u, '');
        return {
          Program(node) {
            const hasClass = node.body.some(
              (statement) =>
                statement.type === 'ExportNamedDeclaration' &&
                statement.declaration?.type === 'ClassDeclaration' &&
                statement.declaration.id?.name === filename,
            );
            if (!hasClass) context.report({ node, messageId: 'invalid' });
          },
        };
      },
    },
    'module-constant-type-separation': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Keep runtime constants and type declarations in paired module files',
        },
        schema: [],
        messages: {
          constants: 'Type aliases and interfaces belong in *.types.ts.',
          types:
            'Runtime values belong in the implementation/constants module.',
        },
      },
      create(context) {
        const isConstants = context.filename.endsWith('.constants.ts');
        const isTypes =
          context.filename.endsWith('.types.ts') ||
          context.filename.endsWith('.d.mts');
        return {
          ExportNamedDeclaration(node) {
            if (
              isConstants &&
              (node.declaration?.type === 'TSTypeAliasDeclaration' ||
                node.declaration?.type === 'TSInterfaceDeclaration')
            )
              context.report({ node, messageId: 'constants' });
            if (
              isTypes &&
              (node.declaration?.type === 'VariableDeclaration' ||
                node.declaration?.type === 'FunctionDeclaration' ||
                node.declaration?.type === 'ClassDeclaration' ||
                node.specifiers.some(
                  (specifier) => specifier.exportKind !== 'type',
                ))
            )
              context.report({ node, messageId: 'types' });
          },
        };
      },
    },
    'route-wiring-only': {
      meta: {
        type: 'problem',
        docs: { description: 'Keep route files limited to route wiring' },
        schema: [],
        messages: {
          invalid:
            'Route files must not declare functions or additional components.',
        },
      },
      create(context) {
        return {
          Program(node) {
            const hasLocalFunction = node.body.some(
              (statement) =>
                statement.type === 'FunctionDeclaration' ||
                (statement.type === 'VariableDeclaration' &&
                  statement.declarations.some(
                    (declaration) =>
                      declaration.init?.type === 'ArrowFunctionExpression',
                  )),
            );
            if (hasLocalFunction)
              context.report({ node, messageId: 'invalid' });
          },
        };
      },
    },
    'component-props-suffix': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Require component parameter contracts to end in Props',
        },
        schema: [],
        messages: {
          invalid: 'Component parameter contracts must end in "Props".',
        },
      },
      create(context) {
        return {
          VariableDeclarator(node) {
            if (
              node.id.type !== 'Identifier' ||
              !/^[A-Z]/u.test(node.id.name) ||
              node.init?.type !== 'ArrowFunctionExpression' ||
              node.init.params.length !== 1
            )
              return;

            const [parameter] = node.init.params;
            if (
              parameter.typeAnnotation?.typeAnnotation.type !==
              'TSTypeReference'
            )
              return;

            const typeName = parameter.typeAnnotation.typeAnnotation.typeName;
            if (
              typeName.type === 'Identifier' &&
              !typeName.name.endsWith('Props')
            )
              context.report({ node: typeName, messageId: 'invalid' });
          },
        };
      },
    },
    'usecase-params-suffix': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Require use-case parameter objects to end in Params',
        },
        schema: [],
        messages: {
          invalid: 'Use-case parameter-object contracts must end in "Params".',
          inline:
            'Use-case object contracts must be named Params types from the paired *.types.ts file.',
          paired:
            'Use-case Params contracts must be imported from the paired *.types.ts file.',
        },
      },
      create(context) {
        const filename = context.filename.split('/').at(-1) ?? '';
        const pairedSource = `./${filename.replace(/\.tsx?$/u, '')}.types`;
        const pairedTypeNames = new Set();

        return {
          Program(node) {
            for (const statement of node.body) {
              if (
                statement.type !== 'ImportDeclaration' ||
                statement.source.value !== pairedSource
              )
                continue;

              for (const specifier of statement.specifiers) {
                if (specifier.type === 'ImportSpecifier')
                  pairedTypeNames.add(specifier.local.name);
              }
            }
          },
          ArrowFunctionExpression(node) {
            for (const parameter of node.params) {
              const annotation = parameter.typeAnnotation?.typeAnnotation;
              if (annotation?.type === 'TSTypeLiteral') {
                context.report({ node: annotation, messageId: 'inline' });
                continue;
              }
              if (annotation?.type !== 'TSTypeReference') continue;

              const { typeName } = annotation;
              const isObjectContract =
                parameter.type === 'ObjectPattern' ||
                (typeName.type === 'Identifier' &&
                  typeName.name.endsWith('Params'));
              if (!isObjectContract || typeName.type !== 'Identifier') continue;
              if (!typeName.name.endsWith('Params')) {
                context.report({ node: typeName, messageId: 'invalid' });
                continue;
              }
              if (!pairedTypeNames.has(typeName.name))
                context.report({ node: typeName, messageId: 'paired' });
            }
          },
        };
      },
    },
    'usecase-module-layout': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Require consistent application use-case modules and placement',
        },
        schema: [],
        messages: {
          constant:
            'Runtime constants and configuration must live outside use-case modules.',
          export:
            'A use-case module must export exactly one arrow function named "{{expected}}".',
          layout:
            'Use cases must use matching {{expected}}UseCase/{{expected}}UseCase[.types].ts paths.',
          types:
            'Public use-case contracts must live in the paired {{expected}}.types.ts file.',
        },
      },
      create(context) {
        const normalizedFilename = context.filename.replaceAll('\\', '/');
        const marker = '/src/application/usecases/';
        const markerIndex = normalizedFilename.indexOf(marker);
        if (markerIndex === -1) return {};
        const relativePath = normalizedFilename
          .slice(markerIndex + marker.length)
          .split('/');
        const [folder, filename] = relativePath;
        const folderIsValid =
          relativePath.length === 2 && Boolean(folder?.endsWith('UseCase'));
        const expectedImplementation = `${folder ?? ''}.ts`;
        const expectedTypes = `${folder ?? ''}.types.ts`;
        const expectedExport =
          folder === 'LogInUseCase'
            ? 'loginUseCase'
            : folder === 'LogOutUseCase'
              ? 'logoutUseCase'
              : `${folder?.charAt(0).toLowerCase()}${folder?.slice(1)}`;

        return {
          Program(node) {
            if (
              !folderIsValid ||
              (filename !== expectedImplementation &&
                filename !== expectedTypes)
            ) {
              context.report({
                node,
                data: {
                  expected: folder?.replace(/UseCase$/u, '') || '<Name>',
                },
                messageId: 'layout',
              });

              return;
            }

            if (filename === expectedTypes) {
              if (!existsSync(context.filename.replace(/\.types\.ts$/u, '.ts')))
                context.report({
                  node,
                  data: { expected: folder },
                  messageId: 'types',
                });

              return;
            }

            const exportedArrowNames = node.body.flatMap((statement) => {
              if (
                statement.type !== 'ExportNamedDeclaration' ||
                statement.declaration?.type !== 'VariableDeclaration'
              )
                return [];

              return statement.declaration.declarations.flatMap(
                (declaration) =>
                  declaration.id.type === 'Identifier' &&
                  declaration.init?.type === 'ArrowFunctionExpression'
                    ? [declaration.id.name]
                    : [],
              );
            });
            if (
              exportedArrowNames.length !== 1 ||
              exportedArrowNames[0] !== expectedExport
            )
              context.report({
                node,
                data: { expected: expectedExport },
                messageId: 'export',
              });

            for (const statement of node.body) {
              if (
                statement.type === 'TSTypeAliasDeclaration' ||
                statement.type === 'TSInterfaceDeclaration' ||
                (statement.type === 'ExportNamedDeclaration' &&
                  (statement.declaration?.type === 'TSTypeAliasDeclaration' ||
                    statement.declaration?.type === 'TSInterfaceDeclaration'))
              )
                context.report({
                  node: statement,
                  data: { expected: folder },
                  messageId: 'types',
                });

              const variableDeclaration =
                statement.type === 'VariableDeclaration'
                  ? statement
                  : statement.type === 'ExportNamedDeclaration' &&
                      statement.declaration?.type === 'VariableDeclaration'
                    ? statement.declaration
                    : null;
              if (!variableDeclaration) continue;
              const containsUseCaseExport =
                variableDeclaration.declarations.some(
                  (declaration) =>
                    declaration.id.type === 'Identifier' &&
                    declaration.id.name === expectedExport &&
                    declaration.init?.type === 'ArrowFunctionExpression',
                );
              if (!containsUseCaseExport)
                context.report({
                  node: statement,
                  messageId: 'constant',
                });
            }

            for (const statement of node.body) {
              if (statement.type !== 'ImportDeclaration') continue;
              if (
                typeof statement.source.value === 'string' &&
                statement.source.value.startsWith('./') &&
                statement.source.value.includes('.types') &&
                statement.source.value !== `./${folder}.types`
              )
                context.report({
                  node: statement,
                  data: { expected: folder },
                  messageId: 'types',
                });
            }
          },
        };
      },
    },
  },
};

export const sharedTypeScriptConfig = {
  files: ['**/*.{ts,tsx}'],
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
  plugins: {
    'eslint-comments': eslintComments,
    local,
    react,
    'simple-import-sort': simpleImportSort,
  },
  rules: {
    'local/imports-first': 'error',
    curly: ['error', 'all'],
    '@typescript-eslint/ban-ts-comment': [
      'error',
      {
        'ts-check': true,
        'ts-expect-error': true,
        'ts-ignore': true,
        'ts-nocheck': true,
      },
    ],
    '@typescript-eslint/consistent-type-imports': 'error',
    '@typescript-eslint/naming-convention': [
      'error',
      {
        selector: 'interface',
        format: ['PascalCase'],
        custom: { regex: '^(I[A-Z]|Register$)', match: true },
      },
      {
        selector: 'typeAlias',
        format: ['PascalCase'],
        custom: { regex: '^T[A-Z]', match: true },
      },
    ],
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-non-null-assertion': 'error',
    'eslint-comments/no-unlimited-disable': 'error',
    'eslint-comments/no-unused-disable': 'error',
    'eslint-comments/no-use': 'error',
    'padding-line-between-statements': [
      'error',
      { blankLine: 'always', next: 'block-like', prev: '*' },
      { blankLine: 'always', next: 'return', prev: '*' },
      { blankLine: 'always', next: '*', prev: 'block-like' },
      {
        blankLine: 'any',
        next: ['block-like', 'return'],
        prev: ['block-like', 'return'],
      },
    ],
    'simple-import-sort/exports': 'error',
    'simple-import-sort/imports': 'error',
  },
};

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'src/routeTree.gen.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  sharedTypeScriptConfig,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: {
      'check-file': checkFile,
      local,
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    settings: { react: { version: 'detect' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'local/named-render-callbacks': 'error',
      'check-file/filename-naming-convention': [
        'error',
        {
          'src/**/*.types.ts': 'PASCAL_CASE',
          'src/**/*.tsx': 'PASCAL_CASE',
        },
        { ignoreMiddleExtensions: true },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message:
                'Axios is restricted to infrastructure/services/BaseRequest.ts.',
            },
          ],
          patterns: [
            {
              group: ['**/infrastructure/services/**'],
              message:
                'Presentation cannot import infrastructure services directly.',
            },
          ],
        },
      ],
      'react-refresh/only-export-components': [
        'error',
        { allowConstantExport: true },
      ],
      'react/function-component-definition': [
        'error',
        {
          namedComponents: 'arrow-function',
          unnamedComponents: 'arrow-function',
        },
      ],
      'react/jsx-sort-props': [
        'error',
        {
          callbacksLast: true,
          ignoreCase: true,
          reservedFirst: true,
          shorthandFirst: true,
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/application/usecases/**'],
    rules: { 'local/query-usecase-boundary': 'error' },
  },
  {
    files: ['src/**/*.tsx'],
    rules: {
      'local/component-filename-export': 'error',
      'local/component-props-suffix': 'error',
    },
  },
  {
    files: ['src/presentation/hooks/**/*.types.ts'],
    rules: { 'check-file/filename-naming-convention': 'off' },
  },
  {
    files: [
      'src/presentation/features/admin/**/*.tsx',
      'src/presentation/utils/RequestError/*.ts',
    ],
    ignores: ['**/__test__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'BinaryExpression[operator=/^(===|!==)$/] > Literal[value=401]',
          message:
            'Use HTTP_STATUS.UNAUTHORIZED for the HTTP status comparison.',
        },
      ],
    },
  },
  {
    files: ['src/application/usecases/**/*.{ts,tsx}'],
    ignores: [
      'src/application/usecases/queryRuntime.ts',
      'src/application/usecases/*UseCase/*UseCase.hooks.ts',
    ],
    rules: {
      'local/usecase-module-layout': 'error',
      'local/usecase-params-suffix': 'error',
    },
  },
  {
    files: ['src/application/usecases/**/*.tsx'],
    rules: {
      'local/component-filename-export': 'off',
      'local/component-props-suffix': 'off',
    },
  },
  {
    files: ['src/domain/cores/**/*Core.ts'],
    rules: { 'local/core-class-layout': 'error' },
  },
  {
    files: ['src/**/*.{constants,types}.ts'],
    rules: { 'local/module-constant-type-separation': 'error' },
  },
  {
    files: ['src/main.tsx', 'src/routes/**/*.tsx'],
    rules: {
      'check-file/filename-naming-convention': 'off',
      'local/component-filename-export': 'off',
    },
  },
  {
    files: ['src/routes/**/*.tsx'],
    rules: { 'local/route-wiring-only': 'error' },
  },
  {
    files: ['src/infrastructure/services/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message:
                'Axios is restricted to infrastructure/services/BaseRequest.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/infrastructure/services/BaseRequest/BaseRequest.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/main.tsx'],
    rules: { 'no-restricted-imports': 'off' },
  },
);
